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
  limit,
  startAfter,
  increment,
  serverTimestamp,
  writeBatch,
  onSnapshot,
  Unsubscribe,
  runTransaction,
} from 'firebase/firestore';
import { db } from './firebase';
import { trackActiveListener } from './dev-telemetry';
import { schedulePublicCatalogPublish } from './public-catalog-sync';
import type {
  CommunityPost,
  CommunityComment,
  ReactionType,
  CommunityPoll,
} from './types';

const POSTS_COLLECTION = 'community_posts';
const COMMENTS_SUBCOLLECTION = 'comments';
const REACTIONS_SUBCOLLECTION = 'reactions';
const POLL_VOTES_SUBCOLLECTION = 'poll_votes';

const REACTION_FIELD_MAP: Record<ReactionType, 'likes' | 'loves' | 'fires' | 'parties'> = {
  like: 'likes',
  love: 'loves',
  fire: 'fires',
  party: 'parties',
};

function stripUndefined<T extends Record<string, any>>(obj: T): Record<string, any> {
  const result: Record<string, any> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined) {
      result[k] = v;
    }
  }
  return result;
}

function hydratePost(docId: string, data: Record<string, any>): CommunityPost {
  const summary = data.reactionSummary || {};
  return {
    id: docId,
    ...data,
    category: data.category || 'novedad',
    pinned: Boolean(data.pinned),
    commentsEnabled: data.commentsEnabled !== false,
    reactionSummary: {
      likes: Number(summary.likes) || 0,
      loves: Number(summary.loves) || 0,
      fires: Number(summary.fires) || 0,
      parties: Number(summary.parties) || 0,
    },
    commentCount: Number(data.commentCount) || 0,
    createdAt: data.createdAt?.toDate?.() || (data.createdAt ? new Date(data.createdAt) : new Date()),
    updatedAt: data.updatedAt?.toDate?.() || (data.updatedAt ? new Date(data.updatedAt) : new Date()),
  } as CommunityPost;
}

export async function createCommunityPost(
  post: Omit<CommunityPost, 'id' | 'createdAt' | 'updatedAt' | 'reactionSummary' | 'commentCount'>
): Promise<string> {
  const payload = stripUndefined({
    ...post,
    category: post.category || 'novedad',
    pinned: Boolean(post.pinned),
    commentsEnabled: post.commentsEnabled !== false,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    reactionSummary: { likes: 0, loves: 0, fires: 0, parties: 0 },
    commentCount: 0,
  });
  const docRef = await addDoc(collection(db, POSTS_COLLECTION), payload);
  schedulePublicCatalogPublish('create:community_posts');
  return docRef.id;
}

export async function updateCommunityPost(
  postId: string,
  updates: Partial<Omit<CommunityPost, 'id' | 'createdAt' | 'createdBy'>>
): Promise<void> {
  const postRef = doc(db, POSTS_COLLECTION, postId);
  const payload = stripUndefined({
    ...updates,
    updatedAt: serverTimestamp(),
  });
  await updateDoc(postRef, payload);
  schedulePublicCatalogPublish('update:community_posts');
}

export async function togglePinCommunityPost(postId: string, pinned: boolean): Promise<void> {
  await updateDoc(doc(db, POSTS_COLLECTION, postId), {
    pinned,
    updatedAt: serverTimestamp(),
  });
  schedulePublicCatalogPublish('pin:community_posts');
}

export async function toggleArchiveCommunityPost(postId: string, archived: boolean): Promise<void> {
  await updateDoc(doc(db, POSTS_COLLECTION, postId), {
    status: archived ? 'archived' : 'active',
    updatedAt: serverTimestamp(),
  });
  schedulePublicCatalogPublish('archive:community_posts');
}

async function safeDeletePostSubcollection(
  postId: string,
  subcollectionName: string
): Promise<void> {
  try {
    const subRef = collection(db, POSTS_COLLECTION, postId, subcollectionName);
    const snapshot = await getDocs(subRef);
    if (snapshot.empty) return;

    const docs = snapshot.docs;
    for (let i = 0; i < docs.length; i += 400) {
      const batch = writeBatch(db);
      docs.slice(i, i + 400).forEach((docSnap) => {
        batch.delete(docSnap.ref);
      });
      await batch.commit();
    }
  } catch {
    // Subcollection cleanup is best-effort so missing subcollection rules never block deleting the post itself
  }
}

export async function deleteCommunityPost(postId: string): Promise<void> {
  if (!postId) return;

  // Clean up child subcollections safely without letting a subcollection rule block parent deletion
  await Promise.all([
    safeDeletePostSubcollection(postId, COMMENTS_SUBCOLLECTION),
    safeDeletePostSubcollection(postId, REACTIONS_SUBCOLLECTION),
    safeDeletePostSubcollection(postId, POLL_VOTES_SUBCOLLECTION),
  ]);

  await deleteDoc(doc(db, POSTS_COLLECTION, postId));
  schedulePublicCatalogPublish('delete:community_posts');
}

export async function deleteCommunityPostsByBenefitId(benefitId: string): Promise<number> {
  if (!benefitId) return 0;

  const q = query(
    collection(db, POSTS_COLLECTION),
    where('benefitId', '==', benefitId)
  );
  const snapshot = await getDocs(q);
  if (snapshot.empty) return 0;

  let deletedCount = 0;
  for (const docSnap of snapshot.docs) {
    await deleteCommunityPost(docSnap.id);
    deletedCount += 1;
  }
  return deletedCount;
}

export async function getCommunityPosts(
  options: {
    visibility?: 'public' | 'registered' | 'all';
    status?: 'active' | 'archived' | 'all';
    limitCount?: number;
    lastDoc?: any;
  } = {}
): Promise<CommunityPost[]> {
  const { visibility = 'all', status = 'active', limitCount = 50, lastDoc } = options;

  let q =
    status === 'all'
      ? query(collection(db, POSTS_COLLECTION), orderBy('createdAt', 'desc'))
      : query(
          collection(db, POSTS_COLLECTION),
          where('status', '==', status),
          orderBy('createdAt', 'desc')
        );

  if (visibility !== 'all') {
    q =
      status === 'all'
        ? query(
            collection(db, POSTS_COLLECTION),
            where('visibility', '==', visibility),
            orderBy('createdAt', 'desc')
          )
        : query(
            collection(db, POSTS_COLLECTION),
            where('status', '==', status),
            where('visibility', '==', visibility),
            orderBy('createdAt', 'desc')
          );
  }

  if (limitCount) {
    q = query(q, limit(limitCount));
  }

  if (lastDoc) {
    q = query(q, startAfter(lastDoc));
  }

  const snapshot = await getDocs(q);
  return snapshot.docs.map((docSnap) => hydratePost(docSnap.id, docSnap.data()));
}

export function subscribeToCommunityPosts(
  callback: (posts: CommunityPost[]) => void,
  options: { visibility?: 'public' | 'registered' | 'all'; status?: 'active' } = {}
): Unsubscribe {
  const { visibility = 'all', status = 'active' } = options;

  let q = query(
    collection(db, POSTS_COLLECTION),
    where('status', '==', status),
    orderBy('createdAt', 'desc'),
    limit(60)
  );

  if (visibility !== 'all') {
    q = query(
      collection(db, POSTS_COLLECTION),
      where('status', '==', status),
      where('visibility', '==', visibility),
      orderBy('createdAt', 'desc'),
      limit(60)
    );
  }

  const tracker = trackActiveListener(POSTS_COLLECTION, 'subscribeToCommunityPosts');
  const unsub = onSnapshot(
    q,
    (snapshot) => {
      tracker.recordPush(snapshot.docs.length);
      const posts = snapshot.docs.map((docSnap) => hydratePost(docSnap.id, docSnap.data()));
      callback(posts);
    },
    (error) => {
      console.warn('[Community] Snapshot listener error:', error?.message || error);
      callback([]);
    }
  );
  return () => {
    tracker.detach();
    unsub();
  };
}

export async function addComment(
  postId: string,
  comment: Omit<CommunityComment, 'id' | 'createdAt'>
): Promise<string> {
  const batch = writeBatch(db);

  const commentRef = doc(collection(db, POSTS_COLLECTION, postId, COMMENTS_SUBCOLLECTION));
  batch.set(
    commentRef,
    stripUndefined({
      ...comment,
      createdAt: serverTimestamp(),
    })
  );

  const postRef = doc(db, POSTS_COLLECTION, postId);
  batch.update(postRef, {
    commentCount: increment(1),
  });

  await batch.commit();
  return commentRef.id;
}

export async function getComments(postId: string): Promise<CommunityComment[]> {
  const q = query(
    collection(db, POSTS_COLLECTION, postId, COMMENTS_SUBCOLLECTION),
    orderBy('createdAt', 'asc')
  );

  const snapshot = await getDocs(q);
  return snapshot.docs.map((docSnap) => {
    const data = docSnap.data();
    return {
      id: docSnap.id,
      ...data,
      createdAt: data.createdAt?.toDate?.() || new Date(),
    };
  }) as CommunityComment[];
}

export async function deleteComment(postId: string, commentId: string): Promise<void> {
  const batch = writeBatch(db);

  batch.delete(doc(db, POSTS_COLLECTION, postId, COMMENTS_SUBCOLLECTION, commentId));

  const postRef = doc(db, POSTS_COLLECTION, postId);
  batch.update(postRef, {
    commentCount: increment(-1),
  });

  await batch.commit();
}

export async function toggleReaction(
  postId: string,
  userId: string,
  userName: string,
  reactionType: ReactionType
): Promise<{ added: boolean; type: ReactionType | null }> {
  const reactionRef = doc(db, POSTS_COLLECTION, postId, REACTIONS_SUBCOLLECTION, userId);
  const postRef = doc(db, POSTS_COLLECTION, postId);

  const existingReaction = await getDoc(reactionRef);
  const batch = writeBatch(db);
  const targetField = REACTION_FIELD_MAP[reactionType];

  if (existingReaction.exists()) {
    const currentType = existingReaction.data().type as ReactionType;
    const currentField = REACTION_FIELD_MAP[currentType] || 'likes';

    if (currentType === reactionType) {
      batch.delete(reactionRef);
      batch.update(postRef, {
        [`reactionSummary.${currentField}`]: increment(-1),
      });
      await batch.commit();
      return { added: false, type: null };
    } else {
      batch.update(reactionRef, { type: reactionType, createdAt: serverTimestamp() });
      batch.update(postRef, {
        [`reactionSummary.${currentField}`]: increment(-1),
        [`reactionSummary.${targetField}`]: increment(1),
      });
      await batch.commit();
      return { added: true, type: reactionType };
    }
  } else {
    batch.set(reactionRef, {
      type: reactionType,
      userId,
      userName,
      createdAt: serverTimestamp(),
    });
    batch.update(postRef, {
      [`reactionSummary.${targetField}`]: increment(1),
    });
    await batch.commit();
    return { added: true, type: reactionType };
  }
}

export async function getUserReaction(
  postId: string,
  userId: string
): Promise<ReactionType | null> {
  const reactionRef = doc(db, POSTS_COLLECTION, postId, REACTIONS_SUBCOLLECTION, userId);
  const reactionDoc = await getDoc(reactionRef);

  if (reactionDoc.exists()) {
    return reactionDoc.data().type as ReactionType;
  }
  return null;
}

export async function getUserReactionsForPosts(
  postIds: string[],
  userId: string
): Promise<Record<string, ReactionType | null>> {
  const reactions: Record<string, ReactionType | null> = {};

  await Promise.all(
    postIds.map(async (postId) => {
      try {
        reactions[postId] = await getUserReaction(postId, userId);
      } catch {
        reactions[postId] = null;
      }
    })
  );

  return reactions;
}

export async function voteCommunityPoll(
  postId: string,
  userId: string,
  optionId: string
): Promise<{ success: boolean; poll?: CommunityPoll; selectedOptionId?: string; error?: string }> {
  try {
    return await runTransaction(db, async (transaction) => {
      const postRef = doc(db, POSTS_COLLECTION, postId);
      const voteRef = doc(db, POSTS_COLLECTION, postId, POLL_VOTES_SUBCOLLECTION, userId);

      const [postDoc, existingVoteDoc] = await Promise.all([
        transaction.get(postRef),
        transaction.get(voteRef),
      ]);

      if (!postDoc.exists()) {
        throw new Error('Publicación no encontrada.');
      }

      const poll = postDoc.data().poll as CommunityPoll | undefined | null;
      if (!poll || !Array.isArray(poll.options)) {
        throw new Error('Esta publicación no tiene una encuesta activa.');
      }

      if (poll.closesAt && new Date(poll.closesAt) < new Date()) {
        throw new Error('Esta encuesta ya finalizó.');
      }

      const previousOptionId = existingVoteDoc.exists()
        ? (existingVoteDoc.data().optionId as string)
        : null;

      if (previousOptionId === optionId) {
        return { success: true, poll, selectedOptionId: optionId };
      }

      const updatedOptions = poll.options.map((opt) => {
        let votes = Math.max(0, Number(opt.votes) || 0);
        if (opt.id === previousOptionId) votes = Math.max(0, votes - 1);
        if (opt.id === optionId) votes += 1;
        return { ...opt, votes };
      });

      const updatedPoll: CommunityPoll = {
        ...poll,
        options: updatedOptions,
        totalVotes: updatedOptions.reduce((sum, o) => sum + o.votes, 0),
      };

      transaction.set(voteRef, {
        userId,
        optionId,
        votedAt: serverTimestamp(),
      });
      transaction.update(postRef, {
        poll: updatedPoll,
        updatedAt: serverTimestamp(),
      });

      return { success: true, poll: updatedPoll, selectedOptionId: optionId };
    });
  } catch (error: any) {
    console.error('Error voting in poll:', error);
    return { success: false, error: error?.message || 'No se pudo registrar tu voto.' };
  }
}

export async function getUserPollVotesForPosts(
  postIds: string[],
  userId: string
): Promise<Record<string, string | null>> {
  const votes: Record<string, string | null> = {};
  await Promise.all(
    postIds.map(async (postId) => {
      try {
        const snap = await getDoc(
          doc(db, POSTS_COLLECTION, postId, POLL_VOTES_SUBCOLLECTION, userId)
        );
        votes[postId] = snap.exists() ? (snap.data().optionId as string) : null;
      } catch {
        votes[postId] = null;
      }
    })
  );
  return votes;
}
