import { expect, test } from '../src/fixtures';
import { seedBookedConversation } from '../src/support/agent-seed';

test.describe('assistant chats audit log', () => {
  test('a booking made through the assistant shows as Booked with its tool calls', async ({
    page,
    lang,
    apiClient,
    loginPage,
    dashboardPage,
    chatsPage,
    seedData,
    a11y,
  }) => {
    const patient = {
      fullName: `Chat Patient ${lang}${Date.now()}`,
      email: `e2e-chat-${lang}-${Date.now()}@mawid.example`,
      password: 'e2e-password-1',
      locale: lang,
    } as const;
    // The two language projects share one database: take opposite ends of the offered times.
    await seedBookedConversation(apiClient, patient, lang === 'en' ? 'first' : 'last');

    await loginPage.goto();
    await loginPage.signIn(seedData.admin.email, seedData.password);
    await dashboardPage.expectSection('overview');
    await dashboardPage.openSection('chats');
    await dashboardPage.expectSection('chats');
    await chatsPage.expectLocalized();
    await chatsPage.expectLoaded();

    const entry = chatsPage.entry(patient.fullName);
    await expect(entry).toBeVisible();
    await expect(entry).toContainText(chatsPage.outcomeLabel('booked'));

    await entry.getByRole('button').click();
    const transcript = chatsPage.transcript(patient.fullName);
    await expect(transcript).toBeVisible();
    // Email is masked; tool lines are monospace and left-to-right in both languages.
    await expect(transcript).toContainText(`${patient.email[0]}***@mawid.example`);
    await expect(transcript).not.toContainText(patient.email);
    const lines = transcript.getByTestId('tool-line');
    await expect(lines.first()).toContainText('search_doctors(');
    await expect(lines.first()).toHaveAttribute('dir', 'ltr');
    await expect(
      transcript.getByTestId('tool-line').filter({ hasText: 'propose_booking(' }),
    ).toHaveCount(1);

    // Filtering by another outcome hides it; "Booked" brings it back.
    await chatsPage.filterBy('cancelled');
    await expect(chatsPage.entry(patient.fullName)).toHaveCount(0);
    await chatsPage.filterBy('booked');
    await expect(chatsPage.entry(patient.fullName)).toBeVisible();

    await a11y.expectNoSeriousViolations(page);
  });
});
