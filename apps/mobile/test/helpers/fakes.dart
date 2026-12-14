import 'dart:async';
import 'dart:convert';
import 'dart:typed_data';

import 'package:dio/dio.dart';
import 'package:flutter/widgets.dart';
import 'package:mawid/core/network/app_failure.dart';
import 'package:mawid/core/reminders/local_notifications.dart';
import 'package:mawid/features/auth/data/google_auth_client.dart';
import 'package:mawid/features/auth/domain/auth_repository.dart';
import 'package:mawid/features/auth/domain/session.dart';
import 'package:mawid/features/booking/domain/availability.dart';
import 'package:mawid/features/booking/domain/availability_repository.dart';
import 'package:mawid/features/booking/domain/booking.dart';
import 'package:mawid/features/booking/domain/bookings_repository.dart';
import 'package:mawid/features/doctor/domain/doctor_booking.dart';
import 'package:mawid/features/doctor/domain/doctor_bookings_repository.dart';
import 'package:mawid/features/doctor/domain/time_off.dart';
import 'package:mawid/features/doctor/domain/time_off_repository.dart';
import 'package:mawid/features/doctor/domain/week_stats.dart';
import 'package:mawid/features/doctor/domain/week_stats_repository.dart';
import 'package:mawid/features/doctors/domain/doctor.dart';
import 'package:mawid/features/doctors/domain/doctors_repository.dart';
import 'package:mawid/features/notifications/domain/app_notification.dart';
import 'package:mawid/features/notifications/domain/notifications_repository.dart';

export 'memory_secure_store.dart';

AuthUser makeUser({
  UserRole role = UserRole.patient,
  String fullName = 'Youssef Ali',
  String? doctorId,
}) => AuthUser(
  id: 'u-1',
  fullName: fullName,
  email: 'youssef@example.com',
  role: role,
  doctorId: doctorId,
);

Session makeSession({
  UserRole role = UserRole.patient,
  String access = 'access-1',
  String refresh = 'refresh-1',
  String fullName = 'Youssef Ali',
  String? doctorId,
}) => Session(
  user: makeUser(role: role, fullName: fullName, doctorId: doctorId),
  accessToken: access,
  refreshToken: refresh,
);

/// Scriptable [AuthRepository]. Each call records its arguments; set a `*Result` or `*Failure`
/// to control the answer. [gate] holds every call until completed (to test loading states).
class FakeAuthRepository implements AuthRepository {
  Session? loginResult;
  Session? signupResult;
  Session? refreshResult;
  AppFailure? loginFailure;
  AppFailure? signupFailure;
  Session? googleResult;
  AppFailure? googleFailure;
  bool demoOn = false;
  Session? demoResult;
  AppFailure? demoFailure;
  AppFailure? refreshFailure;
  AppFailure? logoutFailure;

  Future<void>? gate;

  final List<String> calls = [];
  final List<Map<String, String>> signups = [];
  int refreshCount = 0;

  @override
  Future<Session> login({required String email, required String password}) async {
    calls.add('login:$email:$password');
    await gate;
    if (loginFailure != null) throw loginFailure!;
    return loginResult ?? makeSession();
  }

  @override
  Future<Session> signup({
    required String fullName,
    required String email,
    required String password,
    required String locale,
  }) async {
    calls.add('signup:$email');
    signups.add({'fullName': fullName, 'email': email, 'password': password, 'locale': locale});
    await gate;
    if (signupFailure != null) throw signupFailure!;
    return signupResult ?? makeSession();
  }

  @override
  Future<Session> google({required String idToken, required String locale}) async {
    calls.add('google:$idToken:$locale');
    await gate;
    if (googleFailure != null) throw googleFailure!;
    return googleResult ?? makeSession();
  }

  @override
  Future<bool> demoEnabled() async => demoOn;

  @override
  Future<Session> demo({required String role}) async {
    calls.add('demo:$role');
    await gate;
    if (demoFailure != null) throw demoFailure!;
    return demoResult ?? makeSession();
  }

  @override
  Future<Session> refresh(String refreshToken) async {
    calls.add('refresh:$refreshToken');
    refreshCount++;
    await gate;
    if (refreshFailure != null) throw refreshFailure!;
    return refreshResult ??
        makeSession(access: 'access-$refreshCount', refresh: 'refresh-$refreshCount');
  }

  @override
  Future<void> logout(String refreshToken) async {
    calls.add('logout:$refreshToken');
    if (logoutFailure != null) throw logoutFailure!;
  }

  @override
  Future<AuthUser> me(String accessToken) async {
    calls.add('me:$accessToken');
    return makeUser();
  }
}

/// A scripted HTTP answer for [ScriptedAdapter].
class Reply {
  const Reply(this.status, [this.body]);

  final int status;
  final Object? body;
}

/// Answers requests from a function, recording them. No network involved.
class ScriptedAdapter implements HttpClientAdapter {
  ScriptedAdapter(this.respond);

  final Future<Reply> Function(RequestOptions options) respond;
  final List<RequestOptions> requests = [];

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<Uint8List>? requestStream,
    Future<void>? cancelFuture,
  ) async {
    // Snapshot: a retried request reuses (and mutates) the same options object.
    requests.add(options.copyWith(headers: Map<String, dynamic>.of(options.headers)));
    final reply = await respond(options);
    return ResponseBody.fromString(
      jsonEncode(reply.body ?? <String, Object>{}),
      reply.status,
      headers: {
        Headers.contentTypeHeader: [Headers.jsonContentType],
      },
    );
  }

  @override
  void close({bool force = false}) {}
}

/// The API's session JSON in mobile mode.
Map<String, Object> sessionJson({
  String role = 'PATIENT',
  String access = 'access-1',
  String refresh = 'refresh-1',
}) => {
  'user': {
    'id': 'u-1',
    'fullName': 'Youssef Ali',
    'email': 'youssef@example.com',
    'phone': null,
    'role': role,
    'clinicId': null,
    'locale': 'en',
  },
  'accessToken': access,
  'refreshToken': refresh,
  'expiresIn': 900,
};

Map<String, Object> errorJson(String code) => {
  'error': {'code': code, 'message': 'x', 'requestId': 'req-1'},
};

/// Canned failures, to keep test bodies short.
class AppFailureStub {
  const AppFailureStub();

  AppFailure get expired => const AppFailure(code: AppErrorCode.sessionExpired);
  AppFailure get offline => const AppFailure(code: AppErrorCode.network);
}

/// Scriptable [GoogleAuthClient]: no Google, no plugin. [nextToken] is what the account picker
/// "returns" (`null` = the user cancelled); [signInFailure] makes it fail instead. On the web
/// shape ([supportsButtonTap] false) tests push tokens with [emitToken] / [emitError].
class FakeGoogleAuthClient implements GoogleAuthClient {
  FakeGoogleAuthClient({this.isEnabled = true, this.supportsButtonTap = true});

  @override
  final bool isEnabled;

  @override
  final bool supportsButtonTap;

  String? nextToken = 'google-id-token';
  Exception? signInFailure;
  int signInCount = 0;
  int signOutCount = 0;
  final _tokens = StreamController<String>.broadcast();

  @override
  Future<String?> signIn() async {
    signInCount++;
    if (signInFailure != null) throw signInFailure!;
    return nextToken;
  }

  @override
  Stream<String> get idTokens => _tokens.stream;

  void emitToken(String token) => _tokens.add(token);

  void emitError(Object error) => _tokens.addError(error);

  @override
  Widget webButton({required String locale}) =>
      Text('web-google-button:$locale', key: const Key('google-web-button'));

  @override
  Future<void> signOut() async => signOutCount++;
}

/// Scriptable weekly numbers of the signed-in doctor.
class FakeWeekStatsRepository implements WeekStatsRepository {
  FakeWeekStatsRepository({
    this.stats = const WeekStats(week: '2026-W50', bookings: 12, viaAssistant: 5, noShowPct: 4.2),
  });

  WeekStats stats;
  AppFailure? failure;

  @override
  Future<WeekStats> week() async {
    if (failure != null) throw failure!;
    return stats;
  }
}

/// A scriptable repository that keeps the list in memory, like the server would.
class FakeTimeOffRepository implements TimeOffRepository {
  FakeTimeOffRepository({List<TimeOffBlock>? blocks, List<TimeOffDay>? days})
    : blocks = blocks ?? [],
      daysResult = days ?? defaultTimeOffDays();

  final List<TimeOffBlock> blocks;
  List<TimeOffDay> daysResult;
  AppFailure? listFailure;
  AppFailure? blockFailure;
  int affected = 0;
  final List<Map<String, String?>> blockCalls = [];
  final List<String> unblocked = [];

  @override
  Future<List<TimeOffBlock>> list() async {
    if (listFailure != null) throw listFailure!;
    return List.of(blocks);
  }

  @override
  Future<List<TimeOffDay>> days() async => daysResult;

  @override
  Future<BlockResult> block({
    required String startsAt,
    required String endsAt,
    String? reason,
  }) async {
    if (blockFailure != null) throw blockFailure!;
    blockCalls.add({'startsAt': startsAt, 'endsAt': endsAt, 'reason': reason});
    blocks.add(
      TimeOffBlock(
        id: 'new-${blocks.length}',
        start: WallTime.parse(startsAt),
        end: WallTime.parse(endsAt),
        reason: reason == null || reason.isEmpty ? null : reason,
      ),
    );
    return BlockResult(affectedBookings: affected);
  }

  @override
  Future<void> unblock(String id) async {
    unblocked.add(id);
    blocks.removeWhere((b) => b.id == id);
  }
}

/// 2026-12-12 (Saturday) is closed; 13 (Sunday) and 14 (Monday) are open, all at +02:00.
List<TimeOffDay> defaultTimeOffDays() => [
  const TimeOffDay(date: '2026-12-12', weekday: 6, offset: '+02:00', open: false),
  const TimeOffDay(date: '2026-12-13', weekday: 0, offset: '+02:00', open: true),
  const TimeOffDay(date: '2026-12-14', weekday: 1, offset: '+02:00', open: true),
];

/// The clinic's demo specialties.
const dentistry = Specialty(key: 'dentistry', nameEn: 'Dentistry', nameAr: 'أسنان');
const dermatology = Specialty(key: 'dermatology', nameEn: 'Dermatology', nameAr: 'جلدية');

Doctor makeDoctor({
  String id = 'd1',
  String nameEn = 'Dr. Ahmed Samir',
  String nameAr = 'د. أحمد سمير',
  Specialty specialty = dentistry,
  int fee = 300,
  int visitMinutes = 30,
  double rating = 4.9,
  int ratingCount = 128,
}) => Doctor(
  id: id,
  nameEn: nameEn,
  nameAr: nameAr,
  specialty: specialty,
  feeEgp: fee,
  visitMinutes: visitMinutes,
  ratingAvg: rating,
  ratingCount: ratingCount,
);

List<Doctor> defaultDoctors() => [
  makeDoctor(),
  makeDoctor(id: 'd2', nameEn: 'Dr. Mona Adel', nameAr: 'د. منى عادل', fee: 350, rating: 4.8),
  makeDoctor(
    id: 'd3',
    nameEn: 'Dr. Sara Nabil',
    nameAr: 'د. سارة نبيل',
    specialty: dermatology,
    fee: 400,
  ),
];

Slot makeSlot(String date, String hhmm, {bool available = true}) {
  final startsAt = '${date}T$hhmm:00+02:00';
  return Slot(startsAt: startsAt, time: WallTime.parse(startsAt), available: available);
}

/// 14 days from Thursday 2026-12-10: Friday the 11th is closed, every other day offers
/// 4:00 PM free, 4:30 PM taken, 5:00 PM and 5:30 PM free. With [bookedDays] the first days are
/// open but fully booked.
DoctorAvailability defaultAvailability({int bookedDays = 0}) => DoctorAvailability(
  days: [
    for (var i = 0; i < 14; i++)
      () {
        final date = '2026-12-${(10 + i).toString().padLeft(2, '0')}';
        if (date == '2026-12-11') return AvailabilityDay(date: date, closed: true, slots: const []);
        final booked = i < bookedDays;
        return AvailabilityDay(
          date: date,
          closed: false,
          slots: [
            makeSlot(date, '16:00', available: !booked),
            makeSlot(date, '16:30', available: false),
            makeSlot(date, '17:00', available: !booked),
            makeSlot(date, '17:30', available: !booked),
          ],
        );
      }(),
  ],
);

/// Scriptable [DoctorsRepository]; [gate] holds the list calls (to test loading).
class FakeDoctorsRepository implements DoctorsRepository {
  FakeDoctorsRepository({List<Doctor>? doctors, List<Specialty>? specialties})
    : all = doctors ?? defaultDoctors(),
      specialtyList = specialties ?? [dentistry, dermatology];

  final List<Doctor> all;
  final List<Specialty> specialtyList;
  AppFailure? doctorsFailure;
  AppFailure? specialtiesFailure;
  Future<void>? gate;
  final List<String?> doctorsCalls = [];

  @override
  Future<List<Specialty>> specialties() async {
    if (specialtiesFailure != null) throw specialtiesFailure!;
    return specialtyList;
  }

  @override
  Future<List<Doctor>> doctors({String? specialtyKey}) async {
    doctorsCalls.add(specialtyKey);
    await gate;
    if (doctorsFailure != null) throw doctorsFailure!;
    return [
      for (final d in all)
        if (specialtyKey == null || d.specialty.key == specialtyKey) d,
    ];
  }

  @override
  Future<Doctor> doctor(String id) async {
    if (doctorsFailure != null) throw doctorsFailure!;
    return all.firstWhere((d) => d.id == id);
  }
}

/// Scriptable [AvailabilityRepository]; every doctor gets [availability] unless overridden.
class FakeAvailabilityRepository implements AvailabilityRepository {
  FakeAvailabilityRepository({DoctorAvailability? availability})
    : availability = availability ?? defaultAvailability();

  DoctorAvailability availability;
  final Map<String, DoctorAvailability> byDoctor = {};
  AppFailure? failure;
  Future<void>? gate;
  final List<String> calls = [];

  @override
  Future<DoctorAvailability> forDoctor(String doctorId, {int days = 14}) async {
    calls.add(doctorId);
    await gate;
    if (failure != null) throw failure!;
    return byDoctor[doctorId] ?? availability;
  }
}

/// The "now" the widget tests run at: 2026-12-10 19:00 in Cairo (UTC+2).
final DateTime testNow = DateTime.utc(2026, 12, 10, 17);

/// A booking with Dr. Ahmed (dentistry) unless overridden; [startsAt] carries the clinic offset.
Booking makeBooking({
  String id = 'b1',
  String code = 'MW-2041',
  String startsAt = '2026-12-12T16:30:00+02:00',
  BookingStatus status = BookingStatus.confirmed,
  BookingSource source = BookingSource.app,
  String doctorId = 'd1',
  String nameEn = 'Dr. Ahmed Samir',
  String nameAr = 'د. أحمد سمير',
  bool needsReschedule = false,
  String? rescheduledToStartsAt,
}) => Booking(
  id: id,
  code: code,
  status: status,
  source: source,
  startsAt: startsAt,
  doctorId: doctorId,
  doctorNameEn: nameEn,
  doctorNameAr: nameAr,
  specialty: dentistry,
  feeEgp: 300,
  needsReschedule: needsReschedule,
  rescheduledToStartsAt: rescheduledToStartsAt,
);

/// A [BookingsRepository] that keeps bookings in memory like the server: it remembers the
/// idempotency keys it has seen, cancels and reschedules by status, and can be told to fail.
class FakeBookingsRepository implements BookingsRepository {
  FakeBookingsRepository({List<Booking>? bookings}) : bookings = bookings ?? [];

  final List<Booking> bookings;
  final Map<String, Booking> _byKey = {};

  /// Thrown by the next write (create, cancel, reschedule) once, then cleared.
  AppFailure? nextWriteFailure;
  AppFailure? listFailure;
  Future<void>? gate;
  final List<String> createKeys = [];
  final List<String> cancelled = [];
  final List<({String id, String startsAt})> rescheduled = [];
  int listCalls = 0;
  int _seq = 2100;

  void _failIfScripted() {
    final failure = nextWriteFailure;
    if (failure != null) {
      nextWriteFailure = null;
      throw failure;
    }
  }

  @override
  Future<Booking> create({
    required String doctorId,
    required String startsAt,
    required String idempotencyKey,
  }) async {
    createKeys.add(idempotencyKey);
    await gate;
    _failIfScripted();
    final existing = _byKey[idempotencyKey];
    if (existing != null) return existing;
    final booking = makeBooking(
      id: 'new-$_seq',
      code: 'MW-${_seq++}',
      startsAt: startsAt,
      doctorId: doctorId,
    );
    bookings.add(booking);
    return _byKey[idempotencyKey] = booking;
  }

  @override
  Future<List<Booking>> mine(BookingList list) async {
    listCalls++;
    if (listFailure != null) throw listFailure!;
    return [
      for (final b in bookings)
        if ((b.status == BookingStatus.confirmed) == (list == BookingList.upcoming)) b,
    ];
  }

  @override
  Future<Booking> cancel(String id) async {
    _failIfScripted();
    cancelled.add(id);
    return _replace(
      id,
      (b) => makeBooking(
        id: b.id,
        code: b.code,
        startsAt: b.startsAt,
        status: BookingStatus.cancelled,
      ),
    );
  }

  @override
  Future<Booking> reschedule(String id, {required String startsAt}) async {
    _failIfScripted();
    rescheduled.add((id: id, startsAt: startsAt));
    // Like the API: the old booking is cancelled and points at its replacement.
    _replace(
      id,
      (b) => makeBooking(
        id: b.id,
        code: b.code,
        startsAt: b.startsAt,
        status: BookingStatus.cancelled,
        rescheduledToStartsAt: startsAt,
      ),
    );
    final moved = makeBooking(id: '$id-moved', code: 'MW-${_seq++}', startsAt: startsAt);
    bookings.add(moved);
    return moved;
  }

  Booking _replace(String id, Booking Function(Booking) change) {
    final index = bookings.indexWhere((b) => b.id == id);
    if (index == -1) throw const AppFailure(code: AppErrorCode.notFound);
    return bookings[index] = change(bookings[index]);
  }
}

/// A [LocalNotifications] that records what was scheduled, in memory.
class FakeLocalNotifications implements LocalNotifications {
  FakeLocalNotifications({this.isSupported = true});

  @override
  final bool isSupported;

  bool permissionGranted = true;
  int permissionRequests = 0;
  final Map<int, ScheduledReminder> scheduled = {};
  final List<ScheduledReminder> scheduleCalls = [];
  final List<int> cancelCalls = [];
  final List<ImmediateNotification> shown = [];

  @override
  Future<void> show(ImmediateNotification notification) async => shown.add(notification);

  @override
  Future<bool> requestPermission() async {
    permissionRequests++;
    return permissionGranted;
  }

  @override
  Future<List<PendingReminder>> pending() async => [
    for (final r in scheduled.values) PendingReminder(id: r.id, payload: r.payload),
  ];

  @override
  Future<void> schedule(ScheduledReminder reminder) async {
    scheduleCalls.add(reminder);
    scheduled[reminder.id] = reminder;
  }

  @override
  Future<void> cancel(int id) async {
    cancelCalls.add(id);
    scheduled.remove(id);
  }
}

/// A visit on the doctor's day; [startsAt] and [endsAt] carry the clinic offset.
DoctorBooking makeVisit({
  String id = 'v1',
  String patient = 'Nour Hany',
  String startsAt = '2026-12-10T16:30:00+02:00',
  String endsAt = '2026-12-10T17:00:00+02:00',
  BookingStatus status = BookingStatus.confirmed,
  BookingSource source = BookingSource.app,
}) => DoctorBooking(
  id: id,
  code: 'MW-${id.toUpperCase()}',
  status: status,
  source: source,
  startsAt: startsAt,
  endsAt: endsAt,
  patientName: patient,
);

/// A [DoctorBookingsRepository] with one list per requested day (`null` = today). Marking
/// changes the stored visit like the server does, and can be told to fail or to wait.
class FakeDoctorBookingsRepository implements DoctorBookingsRepository {
  FakeDoctorBookingsRepository({List<DoctorBooking>? today}) : byDay = {null: today ?? []};

  final Map<String?, List<DoctorBooking>> byDay;
  final List<String?> dayCalls = [];
  final List<({String id, BookingStatus status})> marks = [];

  /// Thrown by [forDay] while set.
  AppFailure? listFailure;

  /// Thrown by the next [setStatus] once, then cleared.
  AppFailure? nextMarkFailure;

  /// Holds every [setStatus] until completed (to look at the optimistic state).
  Future<void>? markGate;

  @override
  Future<List<DoctorBooking>> forDay({String? date}) async {
    dayCalls.add(date);
    if (listFailure != null) throw listFailure!;
    return List.of(byDay[date] ?? const []);
  }

  @override
  Future<DoctorBooking> setStatus(String id, BookingStatus status) async {
    marks.add((id: id, status: status));
    await markGate;
    final failure = nextMarkFailure;
    if (failure != null) {
      nextMarkFailure = null;
      throw failure;
    }
    for (final list in byDay.values) {
      final index = list.indexWhere((b) => b.id == id);
      if (index >= 0) return list[index] = list[index].withStatus(status);
    }
    throw const AppFailure(code: AppErrorCode.notFound);
  }
}

/// A notification about a visit the clinic changed; text in both languages.
AppNotification makeNotification({
  String id = 'n1',
  NotificationKind kind = NotificationKind.needsReschedule,
  String bookingId = 'b1',
  String bookingCode = 'MW-2041',
  String startsAt = '2026-12-12T16:30:00+02:00',
  DateTime? createdAt,
  DateTime? readAt,
}) => AppNotification(
  id: id,
  kind: kind,
  bookingId: bookingId,
  bookingCode: bookingCode,
  startsAt: startsAt,
  titleEn:
      kind == NotificationKind.needsReschedule
          ? 'Your visit needs a new time'
          : 'The clinic cancelled your visit',
  titleAr: kind == NotificationKind.needsReschedule ? 'موعدك محتاج وقت جديد' : 'العيادة لغت موعدك',
  bodyEn: 'Dr. Ahmed Samir is unavailable at your visit ($id).',
  bodyAr: 'د. أحمد سمير مش متاح في موعدك ($id).',
  createdAt: createdAt ?? DateTime.utc(2026, 12, 10, 8),
  readAt: readAt,
);

/// An in-memory [NotificationsRepository] that pages like the server (newest first).
class FakeNotificationsRepository implements NotificationsRepository {
  FakeNotificationsRepository({List<AppNotification>? items, this.pageSize = 20})
    : items = items ?? [];

  final List<AppNotification> items;
  final int pageSize;

  AppFailure? listFailure;
  AppFailure? markFailure;
  int listCalls = 0;
  int countCalls = 0;
  final List<String> markedRead = [];
  int markAllCalls = 0;

  @override
  Future<NotificationPage> list({String? cursor}) async {
    listCalls++;
    if (listFailure != null) throw listFailure!;
    final start = cursor == null ? 0 : int.parse(cursor);
    final end = (start + pageSize).clamp(0, items.length);
    return NotificationPage(
      items: items.sublist(start, end),
      nextCursor: end < items.length ? '$end' : null,
    );
  }

  @override
  Future<int> unreadCount() async {
    countCalls++;
    return items.where((n) => !n.isRead).length;
  }

  @override
  Future<void> markRead(String id) async {
    if (markFailure != null) throw markFailure!;
    markedRead.add(id);
    final i = items.indexWhere((n) => n.id == id);
    if (i >= 0) items[i] = items[i].markedRead(DateTime.utc(2026, 12, 10, 9));
  }

  @override
  Future<void> markAllRead() async {
    if (markFailure != null) throw markFailure!;
    markAllCalls++;
    for (var i = 0; i < items.length; i++) {
      items[i] = items[i].markedRead(DateTime.utc(2026, 12, 10, 9));
    }
  }
}
