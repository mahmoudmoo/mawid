import 'package:flutter_test/flutter_test.dart';
import 'package:mawid/core/reminders/local_notifications.dart';

void main() {
  test('the web implementation is unsupported and does nothing', () async {
    const notifications = NoopLocalNotifications();

    expect(notifications.isSupported, isFalse);
    expect(await notifications.requestPermission(), isFalse);
    expect(await notifications.pending(), isEmpty);
    await notifications.schedule(
      ScheduledReminder(id: 1, when: DateTime.utc(2030), title: 't', body: 'b', payload: 'p'),
    );
    await notifications.cancel(1);
    await notifications.show(
      const ImmediateNotification(id: 2, title: 't', body: 'b', payload: 'p'),
    );
    expect(await notifications.pending(), isEmpty);
  });
}
