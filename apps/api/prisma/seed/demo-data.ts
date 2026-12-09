/**
 * The Smile Care demo, matching the approved prototype (docs/design/). Names, fees and ratings
 * are the prototype's; contact details are fictional (`.example` domains).
 */

export const DEMO_CLINIC = {
  name: 'Smile Care Clinic',
  nameAr: 'عيادة سمايل كير',
  timeZone: 'Africa/Cairo',
  address: '14 Makram Ebeid St, Nasr City, Cairo',
  phone: '+20 2 2270 0000',
} as const;

export const DEMO_SPECIALTIES = [
  { key: 'dent', nameEn: 'Dentistry', nameAr: 'أسنان' },
  { key: 'derm', nameEn: 'Dermatology', nameAr: 'جلدية' },
  { key: 'peds', nameEn: 'Pediatrics', nameAr: 'أطفال' },
  { key: 'ortho', nameEn: 'Orthopedics', nameAr: 'عظام' },
] as const;

export type SpecialtyKey = (typeof DEMO_SPECIALTIES)[number]['key'];

export interface DemoDoctor {
  nameEn: string;
  nameAr: string;
  specialty: SpecialtyKey;
  feeEgp: number;
  ratingAvg: number;
  ratingCount: number;
  bioEn: string;
  bioAr: string;
}

export const DEMO_DOCTORS: readonly DemoDoctor[] = [
  {
    nameEn: 'Dr. Ahmed Samir',
    nameAr: 'د. أحمد سمير',
    specialty: 'dent',
    feeEgp: 300,
    ratingAvg: 4.9,
    ratingCount: 128,
    bioEn: 'General dentist with 12 years of experience in fillings, root canals and cleanings.',
    bioAr: 'طبيب أسنان عام بخبرة 12 سنة في الحشو وعلاج العصب والتنظيف.',
  },
  {
    nameEn: 'Dr. Mona Adel',
    nameAr: 'د. منى عادل',
    specialty: 'dent',
    feeEgp: 350,
    ratingAvg: 4.8,
    ratingCount: 94,
    bioEn: 'Cosmetic dentist focused on whitening, veneers and gentle care for anxious patients.',
    bioAr: 'طبيبة تجميل أسنان متخصصة في التبييض والفينير والتعامل الهادئ مع المرضى القلقين.',
  },
  {
    nameEn: 'Dr. Sara Nabil',
    nameAr: 'د. سارة نبيل',
    specialty: 'derm',
    feeEgp: 400,
    ratingAvg: 4.9,
    ratingCount: 210,
    bioEn: 'Dermatologist treating acne, eczema and hair loss, with a cosmetic dermatology clinic.',
    bioAr: 'طبيبة جلدية تعالج حب الشباب والإكزيما وتساقط الشعر، ولها عيادة تجميل جلدية.',
  },
  {
    nameEn: 'Dr. Omar Fathy',
    nameAr: 'د. عمر فتحي',
    specialty: 'peds',
    feeEgp: 350,
    ratingAvg: 4.7,
    ratingCount: 76,
    bioEn: 'Pediatrician for newborns to teenagers: check-ups, vaccinations and common illnesses.',
    bioAr: 'طبيب أطفال من حديثي الولادة حتى المراهقة: متابعة وتطعيمات وأمراض شائعة.',
  },
  {
    nameEn: 'Dr. Karim Hassan',
    nameAr: 'د. كريم حسن',
    specialty: 'ortho',
    feeEgp: 450,
    ratingAvg: 4.8,
    ratingCount: 58,
    bioEn: 'Orthopedic surgeon for sports injuries, joint pain and fracture follow-up.',
    bioAr: 'جراح عظام لإصابات الملاعب وآلام المفاصل ومتابعة الكسور.',
  },
];

/** Index in DEMO_DOCTORS of the doctor linked to the demo doctor login. */
export const LINKED_DOCTOR_INDEX = 0;
/** Index in DEMO_DOCTORS of the doctor with the demo time-off block. */
export const TIME_OFF_DOCTOR_INDEX = 1;

export const DEMO_ADMIN = {
  email: 'admin@smilecare.example',
  fullName: 'Hoda Mostafa',
  phone: '+201000000001',
  locale: 'ar',
} as const;

export const DEMO_DOCTOR_USER = {
  email: 'ahmed.samir@smilecare.example',
  fullName: 'Ahmed Samir',
  phone: '+201000000002',
  locale: 'ar',
} as const;

/** The first patient is the demo login; the others only exist to fill the calendar. */
export const DEMO_PATIENTS = [
  { email: 'youssef.ali@mawid.example', fullName: 'Youssef Ali', locale: 'ar' },
  { email: 'mariam.tarek@mawid.example', fullName: 'Mariam Tarek', locale: 'ar' },
  { email: 'hassan.mahmoud@mawid.example', fullName: 'Hassan Mahmoud', locale: 'ar' },
  { email: 'rana.samy@mawid.example', fullName: 'Rana Samy', locale: 'en' },
  { email: 'ziad.kamal@mawid.example', fullName: 'Ziad Kamal', locale: 'ar' },
  { email: 'salma.adel@mawid.example', fullName: 'Salma Adel', locale: 'en' },
  { email: 'nour.hany@mawid.example', fullName: 'Nour Hany', locale: 'ar' },
  { email: 'laila.fawzy@mawid.example', fullName: 'Laila Fawzy', locale: 'ar' },
] as const;

/** Clinic-local opening hours: Saturday–Thursday 16:00–20:00, Friday closed. */
export const OPEN_WEEKDAYS = [6, 0, 1, 2, 3, 4] as const;
export const OPEN_FROM_MINUTE = 16 * 60;
export const OPEN_TO_MINUTE = 20 * 60;

/** Candidate visit start times (clinic-local) used to spread the demo bookings. */
export const BOOKING_SLOT_MINUTES = [16 * 60, 17 * 60 + 30, 19 * 60] as const;
