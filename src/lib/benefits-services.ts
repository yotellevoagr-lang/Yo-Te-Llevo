import {
  collection,
  doc,
  addDoc,
  updateDoc,
  deleteDoc,
  getDocs,
  getDoc,
  query,
  where,
  orderBy,
  increment,
  serverTimestamp,
  writeBatch,
  runTransaction,
  setDoc,
} from 'firebase/firestore';
import { db } from './firebase';
import { deleteCommunityPostsByBenefitId } from './community-services';
import { schedulePublicCatalogPublish } from './public-catalog-sync';
import type {
  Benefit,
  BenefitRedemption,
  PassengerBenefit,
  DiscountType,
} from './types';

const BENEFITS_COLLECTION = 'benefits';
const REDEMPTIONS_COLLECTION = 'benefit_redemptions';

function stripUndefined<T extends Record<string, any>>(obj: T): Record<string, any> {
  const result: Record<string, any> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined) {
      result[k] = v;
    }
  }
  return result;
}

function hydrateBenefit(docId: string, data: Record<string, any>): Benefit {
  return {
    id: docId,
    ...data,
    applicableTripIds: Array.isArray(data.applicableTripIds) ? data.applicableTripIds : [],
    selectedPassengerIds: Array.isArray(data.selectedPassengerIds) ? data.selectedPassengerIds : [],
    currentUsesTotal: Number(data.currentUsesTotal) || 0,
    maxUsesTotal: Number(data.maxUsesTotal) || 0,
    maxUsesPerPassenger: Number(data.maxUsesPerPassenger) || 1,
    maxPassengersPerUse: Number(data.maxPassengersPerUse) || 1,
    validFrom: data.validFrom?.toDate?.() || new Date(data.validFrom),
    validUntil: data.validUntil?.toDate?.() || new Date(data.validUntil),
    createdAt: data.createdAt?.toDate?.() || new Date(data.createdAt || Date.now()),
  } as Benefit;
}

export async function createBenefit(
  benefit: Omit<Benefit, 'id' | 'createdAt' | 'currentUsesTotal'>
): Promise<string> {
  const payload = stripUndefined({
    ...benefit,
    code: benefit.code.trim().toUpperCase(),
    currentUsesTotal: 0,
    createdAt: serverTimestamp(),
    validFrom: benefit.validFrom,
    validUntil: benefit.validUntil,
  });
  const docRef = await addDoc(collection(db, BENEFITS_COLLECTION), payload);
  schedulePublicCatalogPublish('create:benefits');
  return docRef.id;
}

export async function updateBenefit(
  benefitId: string,
  updates: Partial<Omit<Benefit, 'id' | 'createdAt' | 'createdBy'>>
): Promise<void> {
  const benefitRef = doc(db, BENEFITS_COLLECTION, benefitId);
  const payload = stripUndefined({
    ...updates,
    ...(updates.code ? { code: updates.code.trim().toUpperCase() } : {}),
  });
  await updateDoc(benefitRef, payload);
  schedulePublicCatalogPublish('update:benefits');
}

export async function deleteBenefit(
  benefitId: string
): Promise<{ deletedCommunityPosts: number }> {
  await deleteDoc(doc(db, BENEFITS_COLLECTION, benefitId));
  let deletedCommunityPosts = 0;
  try {
    deletedCommunityPosts = await deleteCommunityPostsByBenefitId(benefitId);
  } catch (err) {
    console.warn('[Benefits] Could not cascade-delete linked community posts:', err);
  }
  schedulePublicCatalogPublish('delete:benefits');
  return { deletedCommunityPosts };
}

export async function getBenefitById(benefitId: string): Promise<Benefit | null> {
  const docSnap = await getDoc(doc(db, BENEFITS_COLLECTION, benefitId));
  if (!docSnap.exists()) return null;
  return hydrateBenefit(docSnap.id, docSnap.data());
}

export async function getBenefitByCode(code: string): Promise<Benefit | null> {
  const q = query(
    collection(db, BENEFITS_COLLECTION),
    where('code', '==', code.trim().toUpperCase())
  );
  const snapshot = await getDocs(q);

  if (snapshot.empty) return null;

  const docSnap = snapshot.docs[0];
  return hydrateBenefit(docSnap.id, docSnap.data());
}

export async function getAllBenefits(
  options: { status?: 'active' | 'inactive' | 'expired' | 'draft' | 'all' } = {}
): Promise<Benefit[]> {
  const { status = 'all' } = options;

  let q = query(collection(db, BENEFITS_COLLECTION), orderBy('createdAt', 'desc'));

  if (status !== 'all') {
    q = query(
      collection(db, BENEFITS_COLLECTION),
      where('status', '==', status),
      orderBy('createdAt', 'desc')
    );
  }

  const snapshot = await getDocs(q);
  return snapshot.docs.map((docSnap) => hydrateBenefit(docSnap.id, docSnap.data()));
}

export async function getAvailableBenefitsForUser(
  userId: string,
  tripId?: string
): Promise<Benefit[]> {
  const now = new Date();

  const q = query(
    collection(db, BENEFITS_COLLECTION),
    where('status', '==', 'active'),
    where('validUntil', '>=', now)
  );

  const snapshot = await getDocs(q);
  const benefits: Benefit[] = [];

  for (const docSnap of snapshot.docs) {
    const benefit = hydrateBenefit(docSnap.id, docSnap.data());

    if (benefit.visibilityScope === 'private') continue;
    if (benefit.validFrom > now) continue;
    if (benefit.maxUsesTotal > 0 && benefit.currentUsesTotal >= benefit.maxUsesTotal) continue;

    if (benefit.eligibleAudience === 'selected') {
      if (!benefit.selectedPassengerIds.includes(userId)) continue;
    }

    if (tripId && benefit.applicableTripIds.length > 0) {
      if (!benefit.applicableTripIds.includes(tripId)) continue;
    }

    benefits.push(benefit);
  }

  return benefits;
}

export async function claimBenefit(
  benefitId: string,
  passengerId: string,
  _passengerName: string
): Promise<{ success: boolean; error?: string }> {
  try {
    const benefit = await getBenefitById(benefitId);
    if (!benefit) {
      return { success: false, error: 'Beneficio no encontrado' };
    }

    if (benefit.status === 'inactive' || benefit.status === 'draft') {
      return { success: false, error: 'Este beneficio no está activo actualmente' };
    }

    const now = new Date();
    if (benefit.validUntil < now) {
      return { success: false, error: 'Este beneficio ha expirado' };
    }

    if (benefit.validFrom > now) {
      return { success: false, error: 'Este beneficio aún no está disponible' };
    }

    if (benefit.maxUsesTotal > 0 && benefit.currentUsesTotal >= benefit.maxUsesTotal) {
      return { success: false, error: 'Este beneficio ha alcanzado su límite de uso' };
    }

    if (
      benefit.eligibleAudience === 'selected' &&
      !benefit.selectedPassengerIds.includes(passengerId)
    ) {
      return { success: false, error: 'Este beneficio es exclusivo para pasajeros seleccionados' };
    }

    const passengerBenefitRef = doc(db, 'passengers', passengerId, 'benefits', benefitId);
    const existingClaim = await getDoc(passengerBenefitRef);

    if (existingClaim.exists()) {
      return { success: false, error: 'Ya has reclamado este beneficio' };
    }

    const passengerBenefit = stripUndefined({
      benefitId: benefit.id,
      benefitCode: benefit.code,
      title: benefit.title,
      description: benefit.description,
      category: benefit.category,
      discountType: benefit.discountType,
      discountValue: benefit.discountValue,
      minPurchaseAmount: benefit.minPurchaseAmount,
      minPassengers: benefit.minPassengers,
      terms: benefit.terms,
      featured: benefit.featured,
      design: benefit.design,
      status: 'available',
      applicableTripIds: benefit.applicableTripIds,
      remainingUses: benefit.maxPassengersPerUse || 1,
      claimedAt: now,
      expiresAt: benefit.validUntil,
    });

    await setDoc(passengerBenefitRef, passengerBenefit);

    return { success: true };
  } catch (error) {
    console.error('Error claiming benefit:', error);
    return { success: false, error: 'Error al reclamar el beneficio' };
  }
}

export async function giftBenefitToPassengers(
  benefitId: string,
  passengers: { id: string; fullName: string }[],
  giftedBy: string
): Promise<{ giftedCount: number; skippedCount: number }> {
  const benefit = await getBenefitById(benefitId);
  if (!benefit) {
    throw new Error('Beneficio no encontrado');
  }

  const now = new Date();
  let giftedCount = 0;
  let skippedCount = 0;

  // Chunk writes into batches of 400 to stay safely within Firestore's 500-op batch limit
  for (let i = 0; i < passengers.length; i += 400) {
    const chunk = passengers.slice(i, i + 400);
    const batch = writeBatch(db);
    let chunkWrites = 0;

    for (const pax of chunk) {
      const ref = doc(db, 'passengers', pax.id, 'benefits', benefit.id);
      const existing = await getDoc(ref);
      if (existing.exists()) {
        skippedCount += 1;
        continue;
      }

      const payload = stripUndefined({
        benefitId: benefit.id,
        benefitCode: benefit.code,
        title: benefit.title,
        description: benefit.description,
        category: benefit.category,
        discountType: benefit.discountType,
        discountValue: benefit.discountValue,
        minPurchaseAmount: benefit.minPurchaseAmount,
        minPassengers: benefit.minPassengers,
        terms: benefit.terms,
        featured: benefit.featured,
        design: benefit.design,
        giftedBy,
        status: 'available',
        applicableTripIds: benefit.applicableTripIds,
        remainingUses: benefit.maxPassengersPerUse || 1,
        claimedAt: now,
        expiresAt: benefit.validUntil,
      });

      batch.set(ref, payload);
      chunkWrites += 1;
      giftedCount += 1;
    }

    if (chunkWrites > 0) {
      await batch.commit();
    }
  }

  return { giftedCount, skippedCount };
}

export async function redeemBenefit(
  benefitId: string,
  passengerId: string,
  passengerName: string,
  bookingId: string,
  tripId: string,
  appliedBy: string,
  options?: {
    source?: 'manual' | 'auto' | 'booking';
    orderAmount?: number;
    savingsAmount?: number;
  }
): Promise<{
  success: boolean;
  discountApplied?: number;
  discountType?: DiscountType;
  savingsAmount?: number;
  error?: string;
}> {
  try {
    return await runTransaction(db, async (transaction) => {
      const benefitRef = doc(db, BENEFITS_COLLECTION, benefitId);
      const benefitDoc = await transaction.get(benefitRef);

      if (!benefitDoc.exists()) {
        throw new Error('Beneficio no encontrado');
      }

      const benefit = benefitDoc.data();
      const now = new Date();

      if (benefit.status === 'inactive' || benefit.status === 'draft') {
        throw new Error('Este beneficio está pausado o en borrador');
      }

      const validUntil = (benefit.validUntil as any)?.toDate?.() || new Date(benefit.validUntil);
      if (validUntil < now) {
        throw new Error('Este beneficio ha expirado');
      }

      if (benefit.maxUsesTotal > 0 && benefit.currentUsesTotal >= benefit.maxUsesTotal) {
        throw new Error('Este beneficio ha alcanzado su límite de uso');
      }

      if (
        tripId &&
        Array.isArray(benefit.applicableTripIds) &&
        benefit.applicableTripIds.length > 0 &&
        !benefit.applicableTripIds.includes(tripId)
      ) {
        throw new Error('Este beneficio no aplica para este viaje');
      }

      if (passengerId && passengerId !== 'manual-counter') {
        const existingRedemptionQuery = query(
          collection(db, REDEMPTIONS_COLLECTION),
          where('benefitId', '==', benefitId),
          where('passengerId', '==', passengerId)
        );
        const existingRedemptions = await getDocs(existingRedemptionQuery);

        if (existingRedemptions.size >= (benefit.maxUsesPerPassenger || 1)) {
          throw new Error('Este pasajero ya usó este beneficio el máximo de veces permitido');
        }
      }

      const redemptionRef = doc(collection(db, REDEMPTIONS_COLLECTION));
      const redemption = stripUndefined({
        benefitId,
        benefitCode: benefit.code,
        passengerId: passengerId || 'manual-counter',
        passengerName: passengerName || 'Cliente en mostrador',
        bookingId: bookingId || undefined,
        tripId: tripId || undefined,
        discountApplied: benefit.discountValue,
        discountType: benefit.discountType,
        orderAmount: options?.orderAmount,
        savingsAmount: options?.savingsAmount,
        usedAt: now,
        appliedAt: now,
        appliedBy,
        source: options?.source || 'booking',
      });

      transaction.set(redemptionRef, redemption);

      transaction.update(benefitRef, {
        currentUsesTotal: increment(1),
      });

      if (passengerId && passengerId !== 'manual-counter') {
        const passengerBenefitRef = doc(db, 'passengers', passengerId, 'benefits', benefitId);
        const passengerBenefitDoc = await transaction.get(passengerBenefitRef);

        if (passengerBenefitDoc.exists()) {
          const currentData = passengerBenefitDoc.data();
          const newRemainingUses = (currentData.remainingUses || 1) - 1;

          transaction.update(passengerBenefitRef, {
            remainingUses: Math.max(0, newRemainingUses),
            status: newRemainingUses <= 0 ? 'used' : 'available',
            usedAt: newRemainingUses <= 0 ? now : null,
            usedInBookingId: bookingId || null,
          });
        }
      }

      return {
        success: true,
        discountApplied: benefit.discountValue,
        discountType: benefit.discountType,
        savingsAmount: options?.savingsAmount,
      };
    });
  } catch (error: any) {
    console.error('Error redeeming benefit:', error);
    return { success: false, error: error?.message || 'Error al usar el beneficio' };
  }
}

export async function getPassengerBenefits(passengerId: string): Promise<PassengerBenefit[]> {
  const q = query(
    collection(db, 'passengers', passengerId, 'benefits'),
    orderBy('claimedAt', 'desc')
  );

  const snapshot = await getDocs(q);
  const now = new Date();
  return snapshot.docs.map((docSnap) => {
    const data = docSnap.data();
    const expiresAt = data.expiresAt?.toDate?.() || new Date(data.expiresAt);
    const rawStatus = data.status as 'available' | 'used' | 'expired';
    const effectiveStatus: 'available' | 'used' | 'expired' =
      rawStatus === 'available' && expiresAt < now ? 'expired' : rawStatus;

    return {
      id: docSnap.id,
      ...data,
      applicableTripIds: Array.isArray(data.applicableTripIds) ? data.applicableTripIds : [],
      status: effectiveStatus,
      claimedAt: data.claimedAt?.toDate?.() || new Date(data.claimedAt),
      expiresAt,
      usedAt: data.usedAt?.toDate?.() || undefined,
    };
  }) as PassengerBenefit[];
}

export async function getPassengerRedemptions(passengerId: string): Promise<BenefitRedemption[]> {
  const q = query(
    collection(db, REDEMPTIONS_COLLECTION),
    where('passengerId', '==', passengerId),
    orderBy('usedAt', 'desc')
  );

  const snapshot = await getDocs(q);
  return snapshot.docs.map((docSnap) => {
    const data = docSnap.data();
    const usedAt = data.usedAt?.toDate?.() || data.appliedAt?.toDate?.() || new Date();
    return {
      id: docSnap.id,
      ...data,
      usedAt,
      appliedAt: usedAt,
    };
  }) as BenefitRedemption[];
}

export async function getRedemptionsByBenefit(benefitId: string): Promise<BenefitRedemption[]> {
  const q = query(
    collection(db, REDEMPTIONS_COLLECTION),
    where('benefitId', '==', benefitId),
    orderBy('usedAt', 'desc')
  );

  const snapshot = await getDocs(q);
  return snapshot.docs.map((docSnap) => {
    const data = docSnap.data();
    const usedAt = data.usedAt?.toDate?.() || data.appliedAt?.toDate?.() || new Date();
    return {
      id: docSnap.id,
      ...data,
      usedAt,
      appliedAt: usedAt,
    };
  }) as BenefitRedemption[];
}

export async function checkPassengerCanUseBenefit(
  benefitId: string,
  passengerId: string
): Promise<{ canUse: boolean; reason?: string }> {
  const redemptionsQuery = query(
    collection(db, REDEMPTIONS_COLLECTION),
    where('benefitId', '==', benefitId),
    where('passengerId', '==', passengerId)
  );

  const existingRedemptions = await getDocs(redemptionsQuery);

  if (existingRedemptions.size > 0) {
    return { canUse: false, reason: 'Este pasajero ya usó este beneficio' };
  }

  return { canUse: true };
}

export function generateBenefitCode(prefix?: string): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const cleanPrefix = prefix
    ? prefix
        .replace(/[^A-Za-z0-9]/g, '')
        .toUpperCase()
        .slice(0, 6)
    : '';
  const suffixLen = cleanPrefix ? 4 : 8;
  let suffix = '';
  for (let i = 0; i < suffixLen; i++) {
    suffix += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return cleanPrefix ? `${cleanPrefix}-${suffix}` : suffix;
}
