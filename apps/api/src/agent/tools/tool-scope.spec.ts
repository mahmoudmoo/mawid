import { clinicScoped } from './tool-scope';

describe('clinicScoped', () => {
  it("narrows the patient principal to the conversation's clinic, keeping who they are", () => {
    const principal = { userId: 'p1', role: 'PATIENT' as const, clinicId: null };
    expect(
      clinicScoped({
        principal,
        clinicId: 'c1',
        conversationId: 'cv1',
        locale: 'en',
        timeZone: 'Africa/Cairo',
      }),
    ).toEqual({ userId: 'p1', role: 'PATIENT', clinicId: 'c1' });
    expect(principal.clinicId).toBeNull();
  });
});
