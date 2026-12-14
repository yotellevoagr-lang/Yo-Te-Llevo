import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildClientNotifications,
  buildStaffNotifications,
  formatRelativeTimeEs,
  type ManualNotificationDoc,
} from './notifications-utils';
import { normalizeSecurityPolicies } from './security-utils';
import type { Tour, Reservation, Passenger, Employee, SecurityAuditLog } from './types';

const NOW = new Date(2026, 3, 10, 12, 0, 0); // April 10, 2026

const sampleTours: Tour[] = [
  {
    id: 'tour-urgent',
    destination: 'Bariloche Express',
    date: new Date(2026, 3, 12, 8, 0, 0), // in 2 days
    price: 250000,
    currency: 'ARS',
    isPublic: true,
    isFeatured: true,
    presentationTime: '07:30',
    departurePoint: 'Terminal Retiro',
  },
  {
    id: 'tour-future',
    destination: 'Cataratas del Iguazú',
    date: new Date(2026, 4, 1, 9, 0, 0), // in 21 days
    price: 380000,
    currency: 'ARS',
    isPublic: true,
    isFeatured: false,
  },
  {
    id: 'tour-past',
    destination: 'Viaje Finalizado',
    date: new Date(2026, 2, 1, 9, 0, 0), // past
    price: 100000,
    currency: 'ARS',
    isPublic: true,
  },
];

const sampleReservations: Reservation[] = [
  {
    id: 'res-1',
    tripId: 'tour-urgent',
    passenger: 'Lucía Gómez',
    passengerIds: ['client-1'],
    paxCount: 2,
    assignedSeats: [{ seatId: '1A', unit: 1 }], // missing 1 seat!
    assignedCabins: [],
    status: 'Confirmado',
    paymentStatus: 'Parcial',
    sellerId: 'emp-1',
    finalPrice: 500000,
    installments: {
      count: 2,
      details: [
        { amount: 250000, isPaid: true },
        { amount: 250000, isPaid: false },
      ],
    },
  },
  {
    id: 'res-2',
    tripId: 'tour-future',
    passenger: 'Carlos Díaz',
    passengerIds: ['client-2'],
    paxCount: 1,
    assignedSeats: [],
    assignedCabins: [],
    status: 'Pendiente',
    paymentStatus: 'Pendiente',
    sellerId: 'emp-1',
    finalPrice: 380000,
  },
];

describe('notifications-utils', () => {
  it('builds actionable client notifications including urgent trip departure, unpaid installment, and public upcoming tours', () => {
    const client: Passenger = {
      id: 'client-1',
      fullName: 'Lucía Gómez',
      dni: '38111222',
      phone: '', // incomplete -> should trigger profile reminder
      nationality: 'Argentina',
      tierId: 'adult',
    };

    const manual: ManualNotificationDoc[] = [
      {
        id: 'm1',
        target: 'clients',
        category: 'announcement',
        priority: 'important',
        title: 'Promo invierno 6 cuotas',
        description: 'Reservá esta semana con beneficios.',
        createdAt: NOW.toISOString(),
      },
      {
        id: 'm2',
        target: 'employees',
        category: 'announcement',
        priority: 'urgent',
        title: 'Solo staff',
        description: 'No debe verse en clientes.',
        createdAt: NOW.toISOString(),
      },
    ];

    const list = buildClientNotifications({
      now: NOW,
      user: client,
      tours: sampleTours,
      reservations: sampleReservations,
      securityPolicies: normalizeSecurityPolicies(null),
      manualNotifications: manual,
    });

    assert.ok(list.some((n) => n.id.includes('client_trip_soon_res-1') && n.priority === 'urgent'));
    assert.ok(list.some((n) => n.category === 'payment' && n.description.includes('1 cuota(s)')));
    assert.ok(list.some((n) => n.id === 'manual_m1'));
    assert.equal(list.some((n) => n.id === 'manual_m2'), false);
    assert.ok(list.some((n) => n.category === 'account'));
    assert.ok(list.some((n) => n.id === 'client_upcoming_tour_tour-future'));
    // Past tour should not show up
    assert.equal(list.some((n) => n.id.includes('tour-past')), false);
  });

  it('builds operational Admin notifications with imminent departures, pending confirmations, unpaid balance, missing seats, and security alerts', () => {
    const admin: Employee = {
      id: 'admin-1',
      name: 'Admin',
      dni: '20111222',
      phone: '11223344',
      email: 'admin@yotellevo.com',
    };

    const secLogs: SecurityAuditLog[] = [
      {
        id: 'log-1',
        timestamp: new Date(NOW.getTime() - 2 * 60 * 60 * 1000).toISOString(),
        role: 'admin',
        action: 'login_blocked',
        detail: 'Bloqueo temporal tras 5 intentos fallidos.',
        severity: 'critical',
      },
    ];

    const list = buildStaffNotifications({
      now: NOW,
      role: 'admin',
      user: admin,
      tours: sampleTours,
      reservations: sampleReservations,
      passengers: [
        {
          id: 'client-1',
          fullName: 'Lucía Gómez',
          dni: '38111222',
          phone: '',
          nationality: 'Argentina',
          tierId: 'adult',
        },
      ],
      securityLogs: secLogs,
      securityPolicies: normalizeSecurityPolicies(null),
    });

    assert.ok(list.some((n) => n.id.includes('staff_trip_departure_tour-urgent') && n.priority === 'urgent'));
    assert.ok(list.some((n) => n.id.includes('staff_pending_res_1')));
    assert.ok(list.some((n) => n.id.includes('staff_unpaid_2')));
    assert.ok(list.some((n) => n.id.includes('staff_missing_seats_1')));
    assert.ok(list.some((n) => n.category === 'security' && n.priority === 'urgent'));
    assert.ok(list.some((n) => n.id.includes('staff_incomplete_pax_1')));
  });

  it('builds Employee notifications with required 2FA alert and excludes Admin-only security logs', () => {
    const employee: Employee = {
      id: 'emp-1',
      name: 'Sofía Ventas',
      dni: '35111222',
      phone: '11556677',
    };
    const policies = normalizeSecurityPolicies({
      employees: { twoFactorMode: 'required' },
    });

    const list = buildStaffNotifications({
      now: NOW,
      role: 'employee',
      user: employee,
      tours: sampleTours,
      reservations: sampleReservations,
      securityLogs: [
        {
          id: 'log-admin',
          timestamp: NOW.toISOString(),
          role: 'admin',
          action: 'login_blocked',
          detail: 'Solo admin',
          severity: 'critical',
        },
      ],
      securityPolicies: policies,
    });

    assert.ok(list.some((n) => n.id === 'emp_2fa_required_emp-1' && n.priority === 'urgent'));
    assert.equal(list.some((n) => n.id.includes('admin_sec_logs')), false);
    assert.ok(list.some((n) => n.href?.startsWith('/employee/dashboard')));
  });

  it('formats relative Spanish timestamps cleanly', () => {
    assert.equal(formatRelativeTimeEs(new Date(NOW.getTime() - 20_000).toISOString(), NOW), 'Ahora');
    assert.equal(formatRelativeTimeEs(new Date(NOW.getTime() - 15 * 60_000).toISOString(), NOW), 'Hace 15 min');
    assert.equal(formatRelativeTimeEs(new Date(NOW.getTime() - 3 * 3600_000).toISOString(), NOW), 'Hace 3 h');
  });

  it('strictly excludes non-public tours, past trips (even yesterday), and pending payments when user is not boarding a valid upcoming trip', () => {
    const edgeTours: Tour[] = [
      {
        id: 'tour-private-false',
        destination: 'Borrador Privado',
        date: new Date(2026, 3, 12, 9, 0, 0), // in 2 days, but NOT public
        price: 200000,
        currency: 'ARS',
        isPublic: false,
      },
      {
        id: 'tour-private-undef',
        destination: 'Borrador Sin Bandera',
        date: new Date(2026, 3, 13, 9, 0, 0), // in 3 days, isPublic undefined
        price: 200000,
        currency: 'ARS',
      },
      {
        id: 'tour-yesterday',
        destination: 'Salida de Ayer',
        date: new Date(2026, 3, 9, 9, 0, 0), // 1 day ago (past!)
        price: 150000,
        currency: 'ARS',
        isPublic: true,
      },
      {
        id: 'tour-open-upcoming',
        destination: 'Mendoza Abierto',
        date: new Date(2026, 3, 20, 9, 0, 0), // in 10 days, public
        price: 300000,
        currency: 'ARS',
        isPublic: true,
      },
    ];

    const edgeReservations: Reservation[] = [
      // User created this reservation for someone else (NOT in passengerIds -> not boarding!)
      {
        id: 'res-created-for-other',
        tripId: 'tour-open-upcoming',
        passenger: 'Otro Pasajero',
        passengerIds: ['other-user'],
        paxCount: 1,
        assignedSeats: [],
        assignedCabins: [],
        status: 'Confirmado',
        paymentStatus: 'Pendiente',
        sellerId: 'emp-1',
        finalPrice: 300000,
        createdBy: { by: 'client-no-trip', role: 'client' },
      },
      // Reservation on yesterday's past trip
      {
        id: 'res-past',
        tripId: 'tour-yesterday',
        passenger: 'Cliente Sin Viaje',
        passengerIds: ['client-no-trip'],
        paxCount: 1,
        assignedSeats: [],
        assignedCabins: [],
        status: 'Confirmado',
        paymentStatus: 'Pendiente',
        sellerId: 'emp-1',
        finalPrice: 150000,
      },
      // Reservation on non-public draft trip
      {
        id: 'res-private',
        tripId: 'tour-private-false',
        passenger: 'Cliente Sin Viaje',
        passengerIds: ['client-no-trip'],
        paxCount: 1,
        assignedSeats: [],
        assignedCabins: [],
        status: 'Pendiente',
        paymentStatus: 'Pendiente',
        sellerId: 'emp-1',
        finalPrice: 200000,
      },
      // Reservation pointing to deleted/non-existent trip
      {
        id: 'res-orphan',
        tripId: 'tour-deleted',
        passenger: 'Cliente Sin Viaje',
        passengerIds: ['client-no-trip'],
        paxCount: 1,
        assignedSeats: [],
        assignedCabins: [],
        status: 'Confirmado',
        paymentStatus: 'Pendiente',
        sellerId: 'emp-1',
        finalPrice: 250000,
      },
      // Released (complimentary) passenger on open upcoming trip -> $0 pending
      {
        id: 'res-released',
        tripId: 'tour-open-upcoming',
        passenger: 'Cliente Sin Viaje',
        passengerIds: ['client-released'],
        releasedPassengerIds: ['client-released'],
        paxCount: 1,
        assignedSeats: [],
        assignedCabins: [],
        status: 'Confirmado',
        paymentStatus: 'Pendiente',
        sellerId: 'emp-1',
        finalPrice: 0,
      },
    ];

    const clientNoTrip: Passenger = {
      id: 'client-no-trip',
      fullName: 'Cliente Sin Viaje',
      dni: '30111222',
      phone: '11223344',
      nationality: 'Argentina',
      tierId: 'adult',
    };

    const clientList = buildClientNotifications({
      now: NOW,
      user: clientNoTrip,
      tours: edgeTours,
      reservations: edgeReservations,
      securityPolicies: normalizeSecurityPolicies(null),
    });

    // Must NOT show any payment or booking notifications for non-boarding / past / private / orphan reservations
    assert.equal(clientList.some((n) => n.category === 'payment'), false);
    assert.equal(clientList.some((n) => n.category === 'booking'), false);
    // Must NOT show private or past tours
    assert.equal(clientList.some((n) => n.id.includes('tour-private-false')), false);
    assert.equal(clientList.some((n) => n.id.includes('tour-private-undef')), false);
    assert.equal(clientList.some((n) => n.id.includes('tour-yesterday')), false);
    // Should ONLY show the open upcoming tour
    assert.ok(clientList.some((n) => n.id === 'client_upcoming_tour_tour-open-upcoming'));

    // Released passenger should not get pending payment either
    const releasedClientList = buildClientNotifications({
      now: NOW,
      user: { ...clientNoTrip, id: 'client-released' },
      tours: edgeTours,
      reservations: edgeReservations,
      securityPolicies: normalizeSecurityPolicies(null),
    });
    assert.equal(releasedClientList.some((n) => n.category === 'payment'), false);

    // Staff (Admin & Employees) MUST STILL receive operational alerts for upcoming private/closed
    // trips (departures, pending confirmations, pending balances, draft notices), while still excluding past trips!
    const staffList = buildStaffNotifications({
      now: NOW,
      role: 'admin',
      user: { id: 'admin-1', name: 'Admin', dni: '1', phone: '1' },
      tours: edgeTours,
      reservations: edgeReservations,
    });
    // Past trips are NEVER shown to staff either
    assert.equal(staffList.some((n) => n.id.includes('tour-yesterday')), false);
    // Upcoming closed/private trip departure IS shown to staff with "(Cerrado al público)" context
    assert.ok(staffList.some((n) => n.id.includes('staff_trip_departure_tour-private-false')));
    // Both res-created-for-other (open upcoming) AND res-private (closed upcoming) count as unpaid (count = 2)
    assert.ok(staffList.some((n) => n.id.startsWith('staff_unpaid_2_')));
    // Pending confirmation on upcoming private/closed trip MUST appear for staff
    assert.ok(staffList.some((n) => n.id.startsWith('staff_pending_res_1_')));
    // Unpublished upcoming draft without reservations triggers Admin draft reminder
    assert.ok(staffList.some((n) => n.id === 'admin_draft_tours_1'));

    // Employee also sees upcoming private/closed trip operational alerts
    const empList = buildStaffNotifications({
      now: NOW,
      role: 'employee',
      user: { id: 'emp-1', name: 'Emp', dni: '2', phone: '2' },
      tours: edgeTours,
      reservations: edgeReservations,
    });
    assert.equal(empList.some((n) => n.id.includes('tour-yesterday')), false);
    assert.ok(empList.some((n) => n.id.includes('staff_trip_departure_tour-private-false')));
    assert.ok(empList.some((n) => n.id.startsWith('staff_pending_res_1_employee')));
  });
});
