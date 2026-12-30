import { Division, Student, Teacher } from '@/types/academic';
import { recalculateDivisionCodes } from './division-engine';

const NOW = '2026-12-16T10:00:00.000Z';

export function createDemoSeedData(): {
  teachers: Teacher[];
  divisions: Division[];
  students: Student[];
} {
  const teachers: Teacher[] = [
    {
      id: 't-1',
      name: 'Ustadh Ahmad Al-Farsi',
      email: 'ahmad@readschool.edu',
      phone: '+91-98450-10001',
      specialization: 'Hifz & Tajweed',
      maxDivisions: 5,
      unavailableTimes: ['10:30', '11:30'],
      unavailableRanges: [{ from: '10:30', to: '12:00' }],
      isActive: true,
      createdAt: NOW,
    },
    {
      id: 't-2',
      name: 'Ustadha Fatima Zahra',
      email: 'fatima@readschool.edu',
      phone: '+91-98450-10002',
      specialization: 'Qaida & Beginner Levels',
      maxDivisions: 6,
      unavailableTimes: ['21:00'],
      unavailableRanges: [{ from: '13:00', to: '16:00' }],
      isActive: true,
      createdAt: NOW,
    },
    {
      id: 't-3',
      name: 'Ustadh Bilal Siddiqui',
      email: 'bilal@readschool.edu',
      phone: '+91-98450-10003',
      specialization: 'Arabic & Tafsir',
      maxDivisions: 5,
      unavailableTimes: [],
      unavailableRanges: [{ from: '06:00', to: '09:00' }],
      isActive: true,
      createdAt: NOW,
    },
    {
      id: 't-4',
      name: 'Ustadha Aisha Rahman',
      email: 'aisha@readschool.edu',
      phone: '+91-98450-10004',
      specialization: 'Tajweed & Fiqh',
      maxDivisions: 6,
      unavailableTimes: [],
      unavailableRanges: [],
      isActive: true,
      createdAt: NOW,
    },
    {
      id: 't-5',
      name: 'Ustadh Yusuf Mansoor',
      email: 'yusuf@readschool.edu',
      phone: '+91-98450-10005',
      specialization: 'Advanced Recitation',
      maxDivisions: 4,
      unavailableTimes: ['06:30'],
      unavailableRanges: [],
      isActive: true,
      createdAt: NOW,
    },
  ];

  const rawDivisions: Division[] = [
    // Level 1 Zone A: 06:30 (AA) and 07:15 (AB) -> Smart Merge candidate (45m gap, <10 students)
    {
      id: 'd-1',
      level: 1,
      zone: 'A',
      timeSlot: '06:30',
      code: 'AA',
      parallelIndex: 1,
      teacherId: 't-2',
      maxCapacity: 10,
      notes: 'Early morning Qaida batch',
      createdAt: '2026-12-01T06:00:00.000Z',
    },
    {
      id: 'd-2',
      level: 1,
      zone: 'A',
      timeSlot: '07:15',
      code: 'AB',
      parallelIndex: 1,
      teacherId: 't-4',
      maxCapacity: 10,
      notes: 'Single student alert + mergeable with AA',
      createdAt: '2026-12-01T06:05:00.000Z',
    },
    // Level 1 Zone C: 19:00 parallel divisions CA (10 students) + CA2 (3 students) + 20:30 CB
    {
      id: 'd-3',
      level: 1,
      zone: 'C',
      timeSlot: '19:00',
      code: 'CA',
      parallelIndex: 1,
      teacherId: 't-2',
      maxCapacity: 10,
      notes: 'Full batch at 7 PM',
      createdAt: '2026-12-01T06:10:00.000Z',
    },
    {
      id: 'd-4',
      level: 1,
      zone: 'C',
      timeSlot: '19:00',
      code: 'CA2',
      parallelIndex: 2,
      teacherId: 't-4',
      maxCapacity: 10,
      notes: 'Parallel overflow batch at 7 PM',
      createdAt: '2026-12-01T06:15:00.000Z',
    },
    {
      id: 'd-5',
      level: 1,
      zone: 'C',
      timeSlot: '20:30',
      code: 'CB',
      parallelIndex: 1,
      teacherId: 't-1',
      maxCapacity: 10,
      notes: null,
      createdAt: '2026-12-01T06:20:00.000Z',
    },
    // Level 3 Zone C: 18:30 (CA, 4 students) and 19:15 (CB, 3 students) -> 45m gap, 7 combined (<10)
    {
      id: 'd-6',
      level: 3,
      zone: 'C',
      timeSlot: '18:30',
      code: 'CA',
      parallelIndex: 1,
      teacherId: 't-1',
      maxCapacity: 10,
      notes: null,
      createdAt: '2026-12-01T06:25:00.000Z',
    },
    {
      id: 'd-7',
      level: 3,
      zone: 'C',
      timeSlot: '19:15',
      code: 'CB',
      parallelIndex: 1,
      teacherId: 't-3',
      maxCapacity: 10,
      notes: null,
      createdAt: '2026-12-01T06:30:00.000Z',
    },
    // Level 5 Zone B: 10:30 (BA, 5 students) and 11:30 (BB, 1 student) -> 60m gap, 6 combined (<10) + Single student alert!
    {
      id: 'd-8',
      level: 5,
      zone: 'B',
      timeSlot: '10:30',
      code: 'BA',
      parallelIndex: 1,
      teacherId: 't-3',
      maxCapacity: 10,
      notes: null,
      createdAt: '2026-12-01T06:35:00.000Z',
    },
    {
      id: 'd-9',
      level: 5,
      zone: 'B',
      timeSlot: '11:30',
      code: 'BB',
      parallelIndex: 1,
      teacherId: 't-4',
      maxCapacity: 10,
      notes: null,
      createdAt: '2026-12-01T06:40:00.000Z',
    },
    // Level 8 Zone A & Zone C
    {
      id: 'd-10',
      level: 8,
      zone: 'A',
      timeSlot: '07:15',
      code: 'AA',
      parallelIndex: 1,
      teacherId: 't-1',
      maxCapacity: 10,
      notes: null,
      createdAt: '2026-12-01T06:45:00.000Z',
    },
    {
      id: 'd-11',
      level: 12,
      zone: 'C',
      timeSlot: '21:00',
      code: 'CA',
      parallelIndex: 1,
      teacherId: 't-5',
      maxCapacity: 10,
      notes: 'Hifz & Advanced Tajweed',
      createdAt: '2026-12-01T06:50:00.000Z',
    },
  ];

  const divisions = recalculateDivisionCodes(rawDivisions);

  const students: Student[] = [];
  let seq = 1001;
  const addStudents = (
    names: string[],
    level: number,
    preferredTime: string,
    preferredZone: 'A' | 'B' | 'C',
    divisionId: string | null
  ) => {
    for (const fullName of names) {
      students.push({
        id: `s-${seq}`,
        admissionNo: `READ-${seq}`,
        fullName,
        level,
        preferredTime,
        preferredZone,
        divisionId,
        guardianContact: `+91-98450-${seq}`,
        notes: null,
        createdAt: NOW,
      });
      seq++;
    }
  };

  // Level 1 AA (4 students) & AB (1 student -> single-student alert!)
  addStudents(
    ['Amina Kareem', 'Yusuf Ali', 'Zainab Tariq', 'Bilal Hasan'],
    1,
    '06:30',
    'A',
    'd-1'
  );
  addStudents(['Saad Abdullah'], 1, '07:15', 'A', 'd-2');

  // Level 1 CA (10 students - full capacity!) & CA2 (3 students)
  addStudents(
    [
      'Maryam Ansari',
      'Hamza Qureshi',
      'Khadija Farooq',
      'Anas Shaikh',
      'Ruqayyah Patel',
      'Salman Khan',
      'Asma Begum',
      'Talha Rizvi',
      'Noor Fatima',
      'Hussain Mirza',
    ],
    1,
    '19:00',
    'C',
    'd-3'
  );
  addStudents(['Rayyan Syed', 'Inaya Merchant', 'Ayaan Deshmukh'], 1, '19:00', 'C', 'd-4');
  addStudents(['Sana Parveen', 'Danish Iqbal', 'Hira Javed', 'Arham Malik'], 1, '20:30', 'C', 'd-5');

  // Level 3 CA (4) & CB (3) -> 45 min apart
  addStudents(['Yahya Mansoor', 'Safiya Nizam', 'Zoya Akhtar', 'Fawaz Ahmed'], 3, '18:30', 'C', 'd-6');
  addStudents(['Musa Ibrahim', 'Aaliyah Baig', 'Daniyal Raza'], 3, '19:15', 'C', 'd-7');

  // Level 5 BA (5) & BB (1 -> single student alert + 60m mergeable)
  addStudents(['Sulaiman Haq', 'Bushra Waheed', 'Faizan Aziz', 'Nadia Latif', 'Rizwan Qazi'], 5, '10:30', 'B', 'd-8');
  addStudents(['Mehwish Jahan'], 5, '11:30', 'B', 'd-9');

  // Level 8 AA (6)
  addStudents(
    ['Tariq Jameel', 'Samira Hameed', 'Waseem Akram', 'Shazia Parvez', 'Imran Hashmi', 'Farhanaaz Ali'],
    8,
    '07:15',
    'A',
    'd-10'
  );

  // Level 12 CA (5)
  addStudents(['Hudhaifah Zaid', 'Sumaira Khan', 'Luqman Hakim', 'Afifa Noor', 'Zaid Haris'], 12, '21:00', 'C', 'd-11');

  // Unassigned Pool Students (ready for Auto-Allocate or Manual Division Assignment)
  addStudents(['Owais Qarni', 'Fatima Tuz Zahra'], 1, '19:00', 'C', null); // Should spill into CA2!
  addStudents(['Junaid Jamshed', 'Ayesha Siddiqua', 'Rohan Baksh'], 2, '18:00', 'C', null); // New Level 2 CA
  addStudents(['Hanzala Zubair'], 7, '08:00', 'A', null); // New Level 7 AA (single student)
  addStudents(
    [
      'Student L4-1',
      'Student L4-2',
      'Student L4-3',
      'Student L4-4',
      'Student L4-5',
      'Student L4-6',
      'Student L4-7',
      'Student L4-8',
      'Student L4-9',
      'Student L4-10',
      'Student L4-11',
      'Student L4-12',
    ],
    4,
    '19:30',
    'C',
    null
  ); // 12 students at same slot -> auto-creates CA (10) + CA2 (2)!

  return { teachers, divisions, students };
}
