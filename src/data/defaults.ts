export interface AppIdentity {
  mapel: string;
  jenjang: string;
  kelas: string;
  materi: string;
  sekolah: string;
  guru: string;
  tahun: string;
}

export interface QuizSettings {
  count: number;
  time: number;
  topic: string;
}

export interface QuestionGraph {
  orig: string;
  trans: string;
  caption?: string;
}

export interface QuizQuestion {
  id: number;
  type: 'pg' | 'isian';
  topic: string;
  difficulty: string;
  question: string;
  options?: string[];
  correct?: number;
  answer?: string;
  formula?: string;
  explanation: string;
  graph?: QuestionGraph;
  roomCode?: string;
  createdAt?: number;
}

export interface TeacherAccount {
  email: string;
  emailKey: string;
  passwordHash: string;
  name: string;
  school: string;
  roomCode: string;
  createdAt: number;
}

export interface RoomConfig {
  roomCode: string;
  teacherEmail: string;
  teacherName: string;
  schoolName: string;
  identity: AppIdentity;
  objectives: string[];
  quizSettings: QuizSettings;
  updatedAt: number;
}

export interface TopicStat {
  correct: number;
  total: number;
}

export interface DetailedQuizItem {
  id: number;
  type: 'pg' | 'isian';
  topic: string;
  difficulty: string;
  question: string;
  userAnswer: string;
  correctAnswer: string;
  isCorrect: boolean;
  formula?: string;
  explanation: string;
  graph?: QuestionGraph;
}

export interface QuizResultRecord {
  id: number;
  roomCode?: string;
  studentName: string;
  studentClass: string;
  date: string;
  durationSec: number;
  score: number;
  correctCount: number;
  wrongCount: number;
  totalQuestions: number;
  category: string;
  topicStats: Record<string, TopicStat>;
  detailedItems: DetailedQuizItem[];
}

export interface MateriItem {
  title: string;
  badge: string;
  simMode: string;
  summary: string;
  sections: { heading: string; body: string }[];
  formulas: string[];
  graph: { orig: string; trans: string; caption: string };
  example: { q: string; steps: string[] };
}

export interface ExampleProblem {
  id: number;
  topic: string;
  difficulty: 'Mudah' | 'Sedang' | 'Menantang';
  title: string;
  question: string;
  formula: string;
  steps: string[];
  finalAnswer: string;
  graph?: { orig: string; trans: string; caption: string };
  simPreset?: {
    mode: 'translasi' | 'refleksi' | 'dilatasi' | 'rotasi' | 'kombinasi';
    objType: 'function' | 'points';
    expr?: string;
    params?: Record<string, unknown>;
  };
}

export const DEFAULT_IDENTITY: AppIdentity = {
  mapel: 'Matematika',
  jenjang: 'SMA/MA',
  kelas: 'XII',
  materi: 'Transformasi Fungsi',
  sekolah: 'SMK Negeri 5 Konawe Selatan',
  guru: 'La Chidir, S.Mat., Gr.',
  tahun: '2026/2027'
};

export const DEFAULT_QUIZ_SETTINGS: QuizSettings = {
  count: 12,
  time: 20,
  topic: 'all'
};

export const DEFAULT_OBJECTIVES: string[] = [
  'Menjelaskan konsep transformasi fungsi dan hubungannya dengan bidang koordinat Kartesius.',
  'Mengidentifikasi jenis-jenis transformasi fungsi (translasi, refleksi, dilatasi, dan rotasi).',
  'Menentukan hasil translasi suatu titik dan persamaan grafik fungsi.',
  'Menentukan hasil refleksi suatu titik dan grafik fungsi terhadap berbagai sumbu/garis pencerminan.',
  'Menentukan hasil dilatasi vertikal, horizontal, maupun seragam pada titik dan grafik fungsi.',
  'Menentukan hasil rotasi suatu titik dan kurva grafik fungsi terhadap pusat O(0,0) maupun P(a,b).',
  'Menentukan persamaan fungsi atau kurva implisit hasil transformasi secara tepat.',
  'Menganalisis kombinasi dua atau lebih transformasi fungsi beserta pengaruh urutan pengerjaannya.',
  'Menyelesaikan permasalahan kontekstual yang berkaitan dengan transformasi fungsi.'
];

export const DEFAULT_QUESTIONS: QuizQuestion[] = [
  // --- KONSEP DASAR (5 SOAL) ---
  {
    id: 101, type: 'pg', topic: 'Konsep Dasar', difficulty: 'Mudah',
    question: 'Dalam transformasi fungsi pada bidang koordinat Kartesius, pernyataan manakah yang PALING TEPAT mengenai titik asal P(x, y) dan bayangannya P\'(x\', y\')?',
    options: [
      'Transformasi memetakan setiap titik pada grafik asal ke tepat satu titik bayangan sesuai aturan geometri tertentu',
      'Transformasi selalu mengubah luas dan bentuk grafik menjadi lebih besar',
      'Transformasi hanya dapat diterapkan pada fungsi linear saja',
      'Titik bayangan selalu berada di kuadran yang sama dengan titik asal',
      'Transformasi tidak mengubah posisi grafik pada sumbu koordinat'
    ],
    correct: 0,
    formula: 'T: (x, y) → (x\', y\')',
    explanation: 'Transformasi geometri memetakan setiap titik P(x, y) pada bidang Kartesius ke titik bayangan P\'(x\', y\') berdasarkan aturan tertentu (geser, cermin, skala, atau putar).'
  },
  {
    id: 102, type: 'pg', topic: 'Konsep Dasar', difficulty: 'Mudah',
    question: 'Jenis transformasi manakah yang termasuk transformasi kaku (isometri), yaitu TIDAK mengubah ukuran maupun bentuk grafik fungsi?',
    options: [
      'Translasi, Refleksi, dan Rotasi',
      'Translasi, Dilatasi, dan Rotasi',
      'Refleksi dan Dilatasi dengan k = 2',
      'Dilatasi vertikal dan Dilatasi horizontal',
      'Hanya Dilatasi terhadap titik asal'
    ],
    correct: 0,
    formula: 'Isometri mempertahankan jarak antar titik',
    explanation: 'Translasi (geser), refleksi (cermin), dan rotasi (putar) hanya mengubah posisi atau orientasi tanpa mengubah bentuk maupun ukuran. Dilatasi (untuk |k| ≠ 1) mengubah ukuran.'
  },
  {
    id: 103, type: 'pg', topic: 'Konsep Dasar', difficulty: 'Sedang',
    question: 'Mengapa pada transformasi grafik fungsi y = f(x) yang digeser ke kanan sejauh 3 satuan, persamaannya menjadi y = f(x - 3) dan bukan y = f(x + 3)?',
    options: [
      'Karena x\' = x + 3 sehingga x = x\' - 3 yang kemudian disubstitusikan ke y = f(x)',
      'Karena sumbu-X positif selalu mengarah ke kiri pada grafik fungsi',
      'Karena pergeseran horizontal selalu berlawanan tanda dengan sumbu-Y',
      'Karena f(x) harus dikalikan dengan -3 terlebih dahulu',
      'Karena translasi hanya memengaruhi nilai y saja'
    ],
    correct: 0,
    formula: 'x\' = x + a ⇒ x = x\' - a ⇒ y\' = f(x\' - a)',
    explanation: 'Untuk mencari persamaan bayangan, kita menyatakan variabel lama (x, y) dalam variabel baru (x\', y\'). Dari x\' = x + 3 diperoleh x = x\' - 3, lalu substitusi ke y = f(x) menghasilkan y = f(x - 3).'
  },
  {
    id: 104, type: 'pg', topic: 'Konsep Dasar', difficulty: 'Sedang',
    question: 'Sebuah grafik parabola y = x² mengalami suatu transformasi sehingga kurva bayangannya tidak lagi memenuhi uji garis vertikal (satu nilai x memiliki dua nilai y). Transformasi manakah yang mungkin terjadi?',
    options: [
      'Rotasi 90° terhadap titik asal O(0,0) atau Refleksi terhadap garis y = x',
      'Translasi oleh vektor T(4, -2)',
      'Refleksi terhadap sumbu-X',
      'Dilatasi vertikal dengan faktor skala k = 3',
      'Refleksi terhadap sumbu-Y'
    ],
    correct: 0,
    formula: 'Uji Garis Vertikal: setiap x memiliki tepat satu y',
    explanation: 'Parabola y = x² jika dicerminkan terhadap y = x atau diputar 90° menjadi parabola horizontal (x = y² atau x = -y²), yang tidak memenuhi uji garis vertikal sehingga bukan lagi fungsi y = f(x).'
  },
  {
    id: 105, type: 'isian', topic: 'Konsep Dasar', difficulty: 'Mudah',
    question: 'Jika suatu transformasi memetakan titik (x, y) menjadi (x + 2, 3y), berapakah koordinat bayangan dari titik A(1, 4)? (Tuliskan dalam format: (x, y))',
    answer: '(3, 12)',
    formula: '(x\', y\') = (x + 2, 3y)',
    explanation: 'Substitusikan x = 1 dan y = 4 ke aturan pemetaan: x\' = 1 + 2 = 3 dan y\' = 3(4) = 12. Jadi bayangannya adalah (3, 12).'
  },

  // --- TRANSLASI (5 SOAL) ---
  {
    id: 201, type: 'pg', topic: 'Translasi', difficulty: 'Mudah',
    question: 'Titik P(-3, 5) ditranslasikan oleh vektor T(6, -2). Koordinat bayangan P\' adalah ...',
    options: ['(3, 3)', '(-9, 7)', '(3, 7)', '(-3, 3)', '(9, -3)'],
    correct: 0,
    formula: 'P\'(x + a, y + b)',
    explanation: 'x\' = -3 + 6 = 3 dan y\' = 5 + (-2) = 3. Maka koordinat bayangan P\' adalah (3, 3).'
  },
  {
    id: 202, type: 'pg', topic: 'Translasi', difficulty: 'Sedang',
    question: 'Grafik fungsi f(x) = x² ditranslasikan ke kanan 2 satuan dan ke atas 3 satuan. Persamaan fungsi bayangannya adalah ...',
    options: [
      'g(x) = (x - 2)² + 3',
      'g(x) = (x + 2)² + 3',
      'g(x) = (x - 2)² - 3',
      'g(x) = (x + 3)² - 2',
      'g(x) = x² + 2x + 3'
    ],
    correct: 0,
    formula: 'g(x) = f(x - a) + b',
    explanation: 'Ke kanan 2 berarti a = +2, ke atas 3 berarti b = +3. Maka g(x) = f(x - 2) + 3 = (x - 2)² + 3.'
  },
  {
    id: 203, type: 'pg', topic: 'Translasi', difficulty: 'Sedang',
    graph: { orig: 'x^2', trans: '(x+3)^2 - 2', caption: 'Grafik biru: f(x) = x² → Grafik merah: g(x)' },
    question: 'Perhatikan grafik di atas! Grafik parabola merah g(x) merupakan hasil translasi dari grafik biru f(x) = x². Vektor translasi yang memetakan grafik biru ke grafik merah adalah ...',
    options: ['T(-3, -2)', 'T(3, -2)', 'T(-3, 2)', 'T(3, 2)', 'T(-2, -3)'],
    correct: 0,
    formula: 'Titik puncak (0,0) → (-3, -2)',
    explanation: 'Titik puncak parabola bergeser dari (0, 0) ke (-3, -2), artinya bergeser ke kiri 3 satuan (a = -3) dan ke bawah 2 satuan (b = -2). Jadi T(-3, -2).'
  },
  {
    id: 204, type: 'pg', topic: 'Translasi', difficulty: 'Menantang',
    question: 'Garis y = 3x - 4 ditranslasikan oleh vektor T(2, -5). Persamaan bayangan garis tersebut adalah ...',
    options: ['y = 3x - 15', 'y = 3x - 3', 'y = 3x + 1', 'y = 3x - 11', 'y = 3x - 7'],
    correct: 0,
    formula: 'y = f(x - a) + b = 3(x - 2) - 4 - 5',
    explanation: 'Substitusikan x = x\' - 2 dan y = y\' + 5 ke y = 3x - 4: y\' + 5 = 3(x\' - 2) - 4 ⇒ y\' = 3x\' - 6 - 4 - 5 = 3x\' - 15.'
  },
  {
    id: 205, type: 'isian', topic: 'Translasi', difficulty: 'Sedang',
    question: 'Jika titik A(4, -1) ditranslasikan oleh T(a, b) menghasilkan bayangan A\'(1, 5), maka nilai a + b adalah ...',
    answer: '3',
    formula: 'a = x\' - x, b = y\' - y',
    explanation: 'a = 1 - 4 = -3 dan b = 5 - (-1) = 6. Maka a + b = -3 + 6 = 3.'
  },

  // --- REFLEKSI (5 SOAL) ---
  {
    id: 301, type: 'pg', topic: 'Refleksi', difficulty: 'Mudah',
    question: 'Bayangan titik B(5, -7) jika direfleksikan terhadap sumbu-Y adalah ...',
    options: ['(-5, -7)', '(5, 7)', '(-5, 7)', '(-7, 5)', '(7, -5)'],
    correct: 0,
    formula: 'Refleksi Sumbu-Y: (x, y) → (-x, y)',
    explanation: 'Refleksi terhadap sumbu-Y mengubah tanda absis x menjadi -x sementara ordinat y tetap. Maka B(5, -7) → B\'(-5, -7).'
  },
  {
    id: 302, type: 'pg', topic: 'Refleksi', difficulty: 'Sedang',
    question: 'Bayangan titik C(2, 6) jika direfleksikan terhadap garis x = 5 adalah ...',
    options: ['(8, 6)', '(3, 6)', '(2, 4)', '(-8, 6)', '(12, 6)'],
    correct: 0,
    formula: 'Refleksi x = h: (x, y) → (2h - x, y)',
    explanation: 'Dengan h = 5, maka x\' = 2(5) - 2 = 8 dan y\' = 6. Bayangannya adalah (8, 6).'
  },
  {
    id: 303, type: 'pg', topic: 'Refleksi', difficulty: 'Sedang',
    graph: { orig: 'x^2 - 1', trans: '-(x^2 - 1)', caption: 'Grafik biru: f(x) = x² - 1 → Grafik merah: g(x)' },
    question: 'Grafik merah pada gambar di atas merupakan hasil refleksi grafik biru f(x) = x² - 1 terhadap sumbu-X. Persamaan grafik merah tersebut adalah ...',
    options: ['g(x) = -x² + 1', 'g(x) = -x² - 1', 'g(x) = x² + 1', 'g(x) = (-x)² - 1', 'g(x) = 1 - 2x²'],
    correct: 0,
    formula: 'Refleksi Sumbu-X: g(x) = -f(x)',
    explanation: 'Pencerminan terhadap sumbu-X mengalikan seluruh fungsi dengan -1: g(x) = -(x² - 1) = -x² + 1.'
  },
  {
    id: 304, type: 'pg', topic: 'Refleksi', difficulty: 'Menantang',
    question: 'Persamaan garis y = 2x + 3 direfleksikan terhadap garis y = x. Persamaan bayangan garis tersebut adalah ...',
    options: ['y = (x - 3) / 2', 'y = 2x - 3', 'y = -2x + 3', 'y = (x + 3) / 2', 'y = -2x - 3'],
    correct: 0,
    formula: 'Refleksi y = x: tukar x dan y ⇒ x = 2y + 3',
    explanation: 'Pada refleksi terhadap garis y = x, berlaku x\' = y dan y\' = x. Substitusi ke y = 2x + 3 memberi x\' = 2y\' + 3 ⇒ 2y\' = x\' - 3 ⇒ y = (x - 3)/2.'
  },
  {
    id: 305, type: 'isian', topic: 'Refleksi', difficulty: 'Sedang',
    question: 'Titik P(-4, 3) direfleksikan terhadap garis y = -x. Tuliskan koordinat bayangan P\'! (Format: (x, y))',
    answer: '(-3, 4)',
    formula: 'Refleksi y = -x: (x, y) → (-y, -x)',
    explanation: 'x\' = -y = -3 dan y\' = -x = -(-4) = 4. Jadi P\'(-3, 4).'
  },

  // --- DILATASI (5 SOAL) ---
  {
    id: 401, type: 'pg', topic: 'Dilatasi', difficulty: 'Mudah',
    question: 'Titik Q(-2, 5) didilatasikan dengan pusat O(0,0) dan faktor skala k = -3. Koordinat bayangan Q\' adalah ...',
    options: ['(6, -15)', '(-6, 15)', '(6, 15)', '(-5, 2)', '(-6, -15)'],
    correct: 0,
    formula: 'D[O, k]: (x, y) → (kx, ky)',
    explanation: 'x\' = (-3)(-2) = 6 dan y\' = (-3)(5) = -15. Jadi bayangan Q\' adalah (6, -15).'
  },
  {
    id: 402, type: 'pg', topic: 'Dilatasi', difficulty: 'Sedang',
    question: 'Grafik fungsi f(x) = x² + 2 mengalami dilatasi VERTIKAL dengan faktor skala k = 3 terhadap sumbu-X. Persamaan hasil dilatasinya adalah ...',
    options: ['g(x) = 3x² + 6', 'g(x) = 3x² + 2', 'g(x) = (x/3)² + 2', 'g(x) = (3x)² + 2', 'g(x) = x² + 6'],
    correct: 0,
    formula: 'Dilatasi Vertikal skala k: g(x) = k · f(x)',
    explanation: 'Dilatasi vertikal mengalikan seluruh nilai y = f(x) dengan k = 3: g(x) = 3(x² + 2) = 3x² + 6.'
  },
  {
    id: 403, type: 'pg', topic: 'Dilatasi', difficulty: 'Menantang',
    question: 'Grafik f(x) = sin(x) mengalami dilatasi HORIZONTAL (peregangan searah sumbu-X) dengan faktor skala k = 2. Persamaan bayangannya adalah ...',
    options: ['g(x) = sin(x/2)', 'g(x) = sin(2x)', 'g(x) = 2 sin(x)', 'g(x) = 0.5 sin(x)', 'g(x) = sin(x + 2)'],
    correct: 0,
    formula: 'Dilatasi Horizontal skala k: g(x) = f(x / k)',
    explanation: 'Karena x\' = 2x maka x = x\'/2. Substitusi ke y = sin(x) menghasilkan g(x) = sin(x/2), sehingga periode gelombang menjadi 2 kali lebih lebar.'
  },
  {
    id: 404, type: 'pg', topic: 'Dilatasi', difficulty: 'Sedang',
    graph: { orig: 'abs(x)', trans: '2*abs(x)', caption: 'Grafik biru: f(x) = |x| → Grafik merah: g(x)' },
    question: 'Grafik merah pada gambar di atas lebih curam 2 kali lipat dibandingkan grafik biru f(x) = |x|. Transformasi yang paling tepat menggambarkan perubahan tersebut adalah ...',
    options: [
      'Dilatasi vertikal dengan faktor skala k = 2',
      'Dilatasi horizontal dengan faktor skala k = 2',
      'Translasi vertikal sejauh +2 satuan',
      'Refleksi terhadap sumbu-Y',
      'Dilatasi vertikal dengan faktor skala k = 0,5'
    ],
    correct: 0,
    formula: 'g(x) = 2|x|',
    explanation: 'Pada x = 1, nilai grafik biru adalah 1 sedangkan grafik merah adalah 2 (y\' = 2y). Ini adalah dilatasi vertikal dengan faktor skala k = 2.'
  },
  {
    id: 405, type: 'isian', topic: 'Dilatasi', difficulty: 'Menantang',
    question: 'Titik R(4, 5) didilatasikan dengan pusat P(1, 2) dan faktor skala k = 2. Tuliskan koordinat bayangan R\'! (Format: (x, y))',
    answer: '(7, 8)',
    formula: 'x\' = a + k(x - a), y\' = b + k(y - b)',
    explanation: 'x\' = 1 + 2(4 - 1) = 1 + 6 = 7 dan y\' = 2 + 2(5 - 2) = 2 + 6 = 8. Jadi R\'(7, 8).'
  },

  // --- ROTASI (5 SOAL) ---
  {
    id: 501, type: 'pg', topic: 'Rotasi', difficulty: 'Mudah',
    question: 'Titik A(3, -5) dirotasikan sebesar 90° berlawanan arah jarum jam dengan pusat O(0,0). Koordinat bayangan A\' adalah ...',
    options: ['(5, 3)', '(-5, -3)', '(-3, 5)', '(5, -3)', '(-5, 3)'],
    correct: 0,
    formula: 'R[O, +90°]: (x, y) → (-y, x)',
    explanation: 'Dengan aturan (x, y) → (-y, x), maka A(3, -5) → A\'(-(-5), 3) = (5, 3).'
  },
  {
    id: 502, type: 'pg', topic: 'Rotasi', difficulty: 'Mudah',
    question: 'Bayangan titik M(-4, 7) jika dirotasikan 180° terhadap pusat O(0,0) adalah ...',
    options: ['(4, -7)', '(-4, -7)', '(7, -4)', '(-7, 4)', '(4, 7)'],
    correct: 0,
    formula: 'R[O, 180°]: (x, y) → (-x, -y)',
    explanation: 'Rotasi 180° membalik tanda kedua koordinat: (-(-4), -7) = (4, -7).'
  },
  {
    id: 503, type: 'pg', topic: 'Rotasi', difficulty: 'Sedang',
    question: 'Garis y = 2x + 4 dirotasikan 180° terhadap titik asal O(0,0). Persamaan bayangan garis tersebut adalah ...',
    options: ['y = 2x - 4', 'y = -2x + 4', 'y = -2x - 4', 'y = 0,5x - 2', 'y = 2x + 4'],
    correct: 0,
    formula: 'x = -x\', y = -y\' ⇒ -y\' = 2(-x\') + 4',
    explanation: 'Substitusi x = -x\' dan y = -y\' ke y = 2x + 4: -y\' = -2x\' + 4 ⇒ y\' = 2x\' - 4.'
  },
  {
    id: 504, type: 'pg', topic: 'Rotasi', difficulty: 'Menantang',
    question: 'Kurva parabola y = x² dirotasikan 90° berlawanan arah jarum jam terhadap O(0,0). Persamaan kurva bayangannya dalam bentuk implisit adalah ...',
    options: ['x = -y²', 'x = y²', 'y = -x²', 'y = √x', 'x² = -y'],
    correct: 0,
    formula: 'R[O, +90°]: x\' = -y, y\' = x ⇒ x = y\', y = -x\'',
    explanation: 'Dari x\' = -y dan y\' = x diperoleh y = -x\' dan x = y\'. Substitusi ke y = x² menghasilkan -x\' = (y\')² atau x = -y² (kurva parabola terbuka ke kiri).'
  },
  {
    id: 505, type: 'isian', topic: 'Rotasi', difficulty: 'Sedang',
    question: 'Titik K(2, 6) dirotasikan 90° SEARAH jarum jam (sama dengan 270° berlawanan arah jarum jam) terhadap O(0,0). Tuliskan koordinat bayangan K\'! (Format: (x, y))',
    answer: '(6, -2)',
    formula: 'R[O, -90°]: (x, y) → (y, -x)',
    explanation: 'Aturan rotasi 90° searah jarum jam adalah (x, y) → (y, -x). Jadi K(2, 6) → K\'(6, -2).'
  },

  // --- KOMBINASI TRANSFORMASI (5 SOAL) ---
  {
    id: 601, type: 'pg', topic: 'Kombinasi', difficulty: 'Sedang',
    question: 'Titik P(2, -3) ditranslasikan oleh T(4, 1) kemudian dilanjutkan dengan refleksi terhadap sumbu-X. Koordinat bayangan akhir P\'\' adalah ...',
    options: ['(6, 2)', '(6, -2)', '(-6, -2)', '(-6, 2)', '(2, 6)'],
    correct: 0,
    formula: 'P → P\'(x+4, y+1) → P\'\'(x\', -y\')',
    explanation: 'Tahap 1 (Translasi): P(2, -3) → P\'(2+4, -3+1) = (6, -2). Tahap 2 (Refleksi Sumbu-X): P\'(6, -2) → P\'\'(6, 2).'
  },
  {
    id: 602, type: 'pg', topic: 'Kombinasi', difficulty: 'Sedang',
    question: 'Grafik f(x) = x² mula-mula direfleksikan terhadap sumbu-X, lalu ditranslasikan ke atas sejauh 4 satuan. Persamaan fungsi bayangan akhirnya adalah ...',
    options: ['h(x) = -x² + 4', 'h(x) = -x² - 4', 'h(x) = -(x + 4)²', 'h(x) = (x - 4)²', 'h(x) = -x² + 2'],
    correct: 0,
    formula: 'y = x² → y = -x² → y = -x² + 4',
    explanation: 'Tahap 1 (Refleksi Sumbu-X): g(x) = -x². Tahap 2 (Translasi T(0, 4)): h(x) = g(x) + 4 = -x² + 4.'
  },
  {
    id: 603, type: 'pg', topic: 'Kombinasi', difficulty: 'Menantang',
    question: 'Bandingkan dua urutan pada f(x) = x²: Urutan A = Translasi T(0, 3) lalu Refleksi Sumbu-X; Urutan B = Refleksi Sumbu-X lalu Translasi T(0, 3). Hasil persamaan akhir Urutan A dan Urutan B berturut-turut adalah ...',
    options: [
      'Urutan A: y = -x² - 3 ; Urutan B: y = -x² + 3',
      'Urutan A: y = -x² + 3 ; Urutan B: y = -x² - 3',
      'Keduanya sama, yaitu y = -x² + 3',
      'Urutan A: y = (x - 3)² ; Urutan B: y = -x² + 3',
      'Keduanya sama, yaitu y = -x² - 3'
    ],
    correct: 0,
    formula: 'Urutan transformasi pada umumnya tidak komutatif',
    explanation: 'Urutan A: x² → x² + 3 → -(x² + 3) = -x² - 3. Urutan B: x² → -x² → -x² + 3. Hasil berbeda, membuktikan urutan sangat berpengaruh!'
  },
  {
    id: 604, type: 'pg', topic: 'Kombinasi', difficulty: 'Menantang',
    question: 'Titik A(1, 2) didilatasikan dengan [O, 3] lalu dirotasikan 90° berlawanan arah jarum jam terhadap O(0,0). Koordinat bayangan akhirnya adalah ...',
    options: ['(-6, 3)', '(6, -3)', '(-3, 6)', '(3, -6)', '(-6, -3)'],
    correct: 0,
    formula: '(1,2) → D[O,3] → (3,6) → R[O,+90°] → (-6,3)',
    explanation: 'Tahap 1 (Dilatasi k=3): (1, 2) → (3, 6). Tahap 2 (Rotasi +90°): (3, 6) → (-6, 3).'
  },
  {
    id: 605, type: 'isian', topic: 'Kombinasi', difficulty: 'Menantang',
    question: 'Titik B(3, 1) direfleksikan terhadap sumbu-Y, kemudian ditranslasikan oleh T(5, -2), lalu didilatasikan terhadap O(0,0) dengan faktor skala k = 2. Tuliskan koordinat akhir B\'\'\'! (Format: (x, y))',
    answer: '(4, -2)',
    formula: 'Ref.Y → T(5,-2) → D[O,2]',
    explanation: 'Tahap 1 (Refleksi Sumbu-Y): (3, 1) → (-3, 1). Tahap 2 (Translasi T(5,-2)): (-3+5, 1-2) = (2, -1). Tahap 3 (Dilatasi k=2): (2×2, -1×2) = (4, -2).'
  }
];

export const MATERI_DATA: Record<string, MateriItem> = {
  konsep: {
    title: '1. Konsep Dasar Transformasi Fungsi',
    badge: 'Fondasi Materi',
    simMode: 'translasi',
    summary: 'Transformasi dalam matematika adalah suatu pemetaan yang memindahkan setiap titik pada bidang koordinat Kartesius ke posisi baru (bayangan) menurut aturan tertentu. Jika diterapkan pada seluruh titik kurva y = f(x), maka terbentuklah grafik fungsi bayangan.',
    sections: [
      {
        heading: 'Pengertian & Hubungan dengan Bidang Kartesius',
        body: 'Setiap fungsi y = f(x) merepresentasikan himpunan tak hingga titik (x, y) pada bidang Kartesius. Transformasi T memetakan titik asal P(x, y) menjadi titik bayangan P\'(x\', y\'). Perubahan posisi (translasi/rotasi/refleksi) maupun perubahan ukuran (dilatasi) ditentukan oleh parameter transformasi.'
      },
      {
        heading: 'Perbedaan Transformasi Titik vs Grafik Fungsi',
        body: 'Pada transformasi titik, kita langsung memasukkan koordinat (x, y) ke rumus untuk mendapatkan (x\', y\'). Sebaliknya, untuk menentukan persamaan grafik hasil transformasi, kita menyatakan variabel lama (x, y) dalam variabel baru (x\', y\'), lalu mensubstitusikannya ke persamaan awal y = f(x).'
      }
    ],
    formulas: [
      'Pemetaan Titik: P(x, y) —T→ P\'(x\', y\')',
      'Langkah Persamaan Grafik: Nyatakan x dan y dalam x\', y\' → substitusi ke y = f(x)',
      'Transformasi Isometri (bentuk tetap): Translasi, Refleksi, Rotasi',
      'Transformasi Non-Isometri (ukuran berubah): Dilatasi dengan |k| ≠ 1'
    ],
    graph: { orig: 'x^2', trans: '(x-2)^2 + 1', caption: 'Ilustrasi: f(x) = x² (biru) → g(x) = (x - 2)² + 1 (merah)' },
    example: {
      q: 'Diketahui aturan transformasi memetakan setiap titik (x, y) menjadi (x + 2, y + 1). Tentukan bayangan titik A(1, 3) dan persamaan bayangan garis y = 2x!',
      steps: [
        '1) Bayangan titik A(1, 3): x\' = 1 + 2 = 3 dan y\' = 3 + 1 = 4 → A\'(3, 4).',
        '2) Untuk garis y = 2x: dari x\' = x + 2 ⇒ x = x\' - 2, dan y\' = y + 1 ⇒ y = y\' - 1.',
        '3) Substitusikan ke y = 2x: (y\' - 1) = 2(x\' - 2) ⇒ y\' = 2x\' - 4 + 1 = 2x\' - 3.',
        'Jadi persamaan bayangannya adalah y = 2x - 3.'
      ]
    }
  },
  translasi: {
    title: '2. Translasi (Pergeseran)',
    badge: 'Isometri',
    simMode: 'translasi',
    summary: 'Translasi adalah perpindahan seluruh titik pada grafik fungsi dengan jarak dan arah yang sama yang dinyatakan oleh vektor translasi T(a, b). Translasi tidak mengubah bentuk, ukuran, maupun orientasi grafik.',
    sections: [
      {
        heading: 'Translasi Horizontal & Vertikal',
        body: 'Komponen a menyatakan pergeseran horizontal: jika a > 0 grafik bergeser ke kanan sejauh a satuan, jika a < 0 bergeser ke kiri. Komponen b menyatakan pergeseran vertikal: jika b > 0 grafik bergeser ke atas sejauh b satuan, jika b < 0 bergeser ke bawah.'
      },
      {
        heading: 'Mengapa Persamaannya Menjadi g(x) = f(x - a) + b?',
        body: 'Karena x\' = x + a dan y\' = y + b, kita memperoleh x = x\' - a dan y = y\' - b. Substitusikan ke y = f(x): y\' - b = f(x\' - a) ⇒ y\' = f(x\' - a) + b. Tanda minus pada (x - a) muncul akibat substitusi balik!'
      }
    ],
    formulas: [
      'Translasi Titik oleh T(a, b): P(x, y) → P\'(x + a, y + b)',
      'Translasi Grafik y = f(x) oleh T(a, b): g(x) = f(x - a) + b',
      'Geser kanan a satuan: f(x - a) | Geser kiri a satuan: f(x + a)',
      'Geser atas b satuan: f(x) + b | Geser bawah b satuan: f(x) - b'
    ],
    graph: { orig: 'x^2', trans: '(x-3)^2 - 2', caption: 'f(x) = x² ditranslasikan T(3, -2) menjadi g(x) = (x - 3)² - 2' },
    example: {
      q: 'Tentukan hasil translasi titik P(-2, 5) dan grafik fungsi f(x) = x² + 2x oleh vektor T(3, -4)!',
      steps: [
        '1) Translasi Titik: P\'(-2 + 3, 5 + (-4)) = P\'(1, 1).',
        '2) Translasi Grafik: g(x) = f(x - 3) + (-4) = (x - 3)² + 2(x - 3) - 4.',
        '3) Uraikan: g(x) = (x² - 6x + 9) + (2x - 6) - 4 = x² - 4x - 1.',
        'Jadi persamaan fungsi hasil translasi adalah g(x) = x² - 4x - 1.'
      ]
    }
  },
  refleksi: {
    title: '3. Refleksi (Pencerminan)',
    badge: 'Isometri',
    simMode: 'refleksi',
    summary: 'Refleksi adalah transformasi yang memindahkan setiap titik pada grafik menggunakan sifat bayangan cermin datar. Jarak titik asal ke garis cermin sama dengan jarak titik bayangan ke garis cermin, dan ruas penghubungnya tegak lurus cermin.',
    sections: [
      {
        heading: 'Jenis-Jenis Garis dan Titik Pencerminan',
        body: 'Pada bidang Kartesius, pencerminan sering dilakukan terhadap Sumbu-X, Sumbu-Y, titik asal O(0,0), garis diagonal y = x dan y = -x, garis vertikal x = h, serta garis horizontal y = k.'
      },
      {
        heading: 'Dampak Refleksi pada Grafik Fungsi',
        body: 'Refleksi terhadap sumbu-X membalik grafik atas-bawah (g(x) = -f(x)), sedangkan terhadap sumbu-Y membalik kiri-kanan (g(x) = f(-x)). Khusus refleksi terhadap garis y = x, grafik bayangan adalah invers relasi x = f(y) yang tidak selalu berupa fungsi eksplisit y = g(x).'
      }
    ],
    formulas: [
      'Sumbu-X: (x, y) → (x, -y) | Grafik: g(x) = -f(x)',
      'Sumbu-Y: (x, y) → (-x, y) | Grafik: g(x) = f(-x)',
      'Titik Asal O(0,0): (x, y) → (-x, -y) | Grafik: g(x) = -f(-x)',
      'Garis y = x: (x, y) → (y, x) | Garis y = -x: (x, y) → (-y, -x)',
      'Garis x = h: (x, y) → (2h - x, y) | Grafik: g(x) = f(2h - x)',
      'Garis y = k: (x, y) → (x, 2k - y) | Grafik: g(x) = 2k - f(x)'
    ],
    graph: { orig: '0.5*(x-1)^2 + 1', trans: '-0.5*(x-1)^2 - 1', caption: 'Refleksi f(x) = 0,5(x-1)² + 1 terhadap sumbu-X → g(x) = -f(x)' },
    example: {
      q: 'Tentukan bayangan titik A(4, -2) dan fungsi f(x) = 2x - 3 jika direfleksikan terhadap garis x = 1!',
      steps: [
        '1) Aturan refleksi garis x = h: x\' = 2h - x dan y\' = y.',
        '2) Bayangan titik A(4, -2) dengan h = 1: x\' = 2(1) - 4 = -2, y\' = -2 → A\'(-2, -2).',
        '3) Persamaan grafik: g(x) = f(2(1) - x) = 2(2 - x) - 3 = 4 - 2x - 3 = -2x + 1.',
        'Jadi persamaan bayangannya adalah g(x) = -2x + 1.'
      ]
    }
  },
  dilatasi: {
    title: '4. Dilatasi (Perbesaran & Pengecilan)',
    badge: 'Perubahan Skala',
    simMode: 'dilatasi',
    summary: 'Dilatasi adalah transformasi yang mengubah ukuran (memperbesar atau memperkecil) objek berdasarkan faktor skala k dan titik pusat tertentu. Pada grafik fungsi, penting membedakan dilatasi vertikal, horizontal, dan seragam.',
    sections: [
      {
        heading: 'Pengaruh Nilai Faktor Skala k',
        body: 'Jika |k| > 1, objek mengalami perbesaran (peregangan). Jika 0 < |k| < 1, objek mengalami pengecilan (penyusutan). Jika k < 0, selain berubah ukuran, posisi grafik juga terbalik melewati pusat dilatasi.'
      },
      {
        heading: 'Membedakan Dilatasi Vertikal vs Horizontal pada Fungsi',
        body: 'Pada dilatasi vertikal (searah sumbu-Y) dengan skala k, koordinat y dikali k sehingga g(x) = k·f(x). Pada dilatasi horizontal (searah sumbu-X) dengan skala k, x\' = k·x ⇒ x = x\'/k sehingga g(x) = f(x/k). Jangan tertukar: f(2x) justru menyusutkan grafik secara horizontal dengan skala k = 1/2!'
      }
    ],
    formulas: [
      'Dilatasi Titik Pusat O(0,0) skala k: P(x, y) → P\'(kx, ky)',
      'Dilatasi Titik Pusat P(a, b) skala k: x\' = a + k(x - a), y\' = b + k(y - b)',
      'Dilatasi Vertikal (sumbu-Y) skala k: g(x) = k · f(x)',
      'Dilatasi Horizontal (sumbu-X) skala k: g(x) = f(x / k)',
      'Dilatasi Seragam Pusat O(0,0) skala k: g(x) = k · f(x / k)'
    ],
    graph: { orig: 'sin(x)', trans: '2.5*sin(x)', caption: 'Dilatasi vertikal f(x) = sin(x) dengan k = 2,5 → g(x) = 2,5 sin(x)' },
    example: {
      q: 'Diketahui f(x) = x² - 4. Tentukan hasil: (a) dilatasi vertikal skala k = 2, dan (b) dilatasi horizontal skala k = 2!',
      steps: [
        '(a) Dilatasi vertikal k = 2: g(x) = 2 · f(x) = 2(x² - 4) = 2x² - 8.',
        '(b) Dilatasi horizontal k = 2: h(x) = f(x / 2) = (x / 2)² - 4 = 0,25x² - 4.',
        'Perhatikan bahwa keduanya menghasilkan grafik yang sangat berbeda!'
      ]
    }
  },
  rotasi: {
    title: '5. Rotasi (Perputaran)',
    badge: 'Isometri & Kurva Implisit',
    simMode: 'rotasi',
    summary: 'Rotasi adalah pemutaran setiap titik objek terhadap suatu titik pusat (O(0,0) atau P(a,b)) sebesar sudut rotasi θ tertentu. Sudut positif (+) berarti berlawanan arah jarum jam (CCW), sedangkan sudut negatif (−) searah jarum jam (CW).',
    sections: [
      {
        heading: 'Aturan Sudut Khusus & Sudut Umum',
        body: 'Untuk sudut-sudut istimewa 90°, 180°, 270°, dan 360° terhadap pusat O(0,0), pemetaan koordinat sangat sederhana. Untuk sudut θ sebarang terhadap pusat P(a, b), digunakan rumus matriks rotasi trigonometri cos θ dan sin θ.'
      },
      {
        heading: 'Kurva Hasil Rotasi Tidak Selalu Berupa Fungsi y = f(x)',
        body: 'Ketika grafik fungsi (seperti y = x²) diputar 90°, kurva bayangannya menjadi parabola yang terbuka menyamping (x = -y²). Karena garis vertikal memotong kurva di dua titik, hasilnya tidak dapat ditulis sebagai satu fungsi eksplisit y = g(x), melainkan dinyatakan dalam bentuk implisit atau parametrik!'
      }
    ],
    formulas: [
      'Rotasi +90° (CCW) pusat O(0,0): (x, y) → (-y, x)',
      'Rotasi 180° pusat O(0,0): (x, y) → (-x, -y)',
      'Rotasi +270° (atau -90° CW) pusat O(0,0): (x, y) → (y, -x)',
      'Rotasi 360° pusat O(0,0): (x, y) → (x, y)',
      'Rotasi Umum θ pusat P(a,b): x\' = a + (x-a)cos θ - (y-b)sin θ ; y\' = b + (x-a)sin θ + (y-b)cos θ'
    ],
    graph: { orig: '0.5*x + 1', trans: '0.5*x - 1', caption: 'Rotasi 180° garis y = 0,5x + 1 terhadap O(0,0) → y = 0,5x - 1' },
    example: {
      q: 'Tentukan bayangan titik B(4, 1) dan kurva y = x² jika dirotasikan 90° berlawanan arah jarum jam terhadap O(0,0)!',
      steps: [
        '1) Aturan R[O, +90°]: x\' = -y dan y\' = x.',
        '2) Bayangan titik B(4, 1): B\'(-1, 4).',
        '3) Untuk kurva y = x²: nyatakan variabel lama ⇒ x = y\' dan y = -x\'.',
        '4) Substitusikan ke y = x²: -x\' = (y\')² ⇒ x = -y² (bentuk implisit karena bukan fungsi terhadap x).'
      ]
    }
  },
  kombinasi: {
    title: '6. Kombinasi (Komposisi) Transformasi',
    badge: 'Analisis Lanjut',
    simMode: 'kombinasi',
    summary: 'Kombinasi transformasi adalah penerapan dua atau lebih transformasi secara berurutan pada objek yang sama. Notasi T₂ ∘ T₁ berarti transformasi T₁ dikerjakan TERLEBIH DAHULU, lalu hasilnya dikenai transformasi T₂.',
    sections: [
      {
        heading: 'Pengaruh Urutan Pelaksanaan Transformasi',
        body: 'Pada umumnya, kombinasi transformasi TIDAK bersifat komutatif (T₂ ∘ T₁ ≠ T₁ ∘ T₂). Misalnya, menggeser parabola ke atas lalu mencerminkannya terhadap sumbu-X akan menghasilkan posisi yang berbeda dibandingkan mencerminkannya dulu baru menggesernya ke atas.'
      },
      {
        heading: 'Strategi Pengerjaan Bertahap',
        body: 'Kerjakan satu transformasi demi satu transformasi secara teliti: Objek Awal → Bayangan Tahap 1 (P\') → Bayangan Tahap 2 (P\'\') → Bayangan Akhir. Di Laboratorium Simulasi, Anda dapat menukar urutan transformasi dan melihat perbandingannya secara visual!'
      }
    ],
    formulas: [
      'Notasi Komposisi: (T₂ ∘ T₁)(P) = T₂(T₁(P))  [Kerjakan T₁ dulu, lalu T₂]',
      'Komposisi 3 Transformasi: (T₃ ∘ T₂ ∘ T₁)(P) = T₃(T₂(T₁(P)))',
      'Sifat Penting: Umumnya T₂ ∘ T₁ ≠ T₁ ∘ T₂ (Urutan sangat menentukan hasil!)'
    ],
    graph: { orig: 'x^2', trans: '-(x-2)^2 + 3', caption: 'Kombinasi f(x)=x²: Refleksi Sumbu-X lalu Translasi T(2, 3) → -(x-2)² + 3' },
    example: {
      q: 'Grafik f(x) = x² mengalami: (1) Dilatasi vertikal k = 2, (2) Refleksi sumbu-X, lalu (3) Translasi T(1, 3). Tentukan persamaan bayangan akhirnya!',
      steps: [
        'Tahap 1 (Dilatasi vertikal k = 2): y₁ = 2x².',
        'Tahap 2 (Refleksi sumbu-X): y₂ = -y₁ = -2x².',
        'Tahap 3 (Translasi T(1, 3)): y₃ = -2(x - 1)² + 3 = -2x² + 4x + 1.',
        'Jadi persamaan fungsi akhir adalah h(x) = -2(x - 1)² + 3.'
      ]
    }
  }
};

export const EXAMPLES_DATA: ExampleProblem[] = [
  {
    id: 1,
    topic: 'Konsep Dasar',
    difficulty: 'Mudah',
    title: 'Menentukan Bayangan Titik dan Persamaan Garis dari Aturan Pemetaan',
    question: 'Suatu transformasi memetakan setiap titik (x, y) menjadi (x + 3, y - 2). Tentukan bayangan titik P(-1, 4) dan bayangan garis y = 2x + 1.',
    formula: 'x\' = x + 3 ⇒ x = x\' - 3 ; y\' = y - 2 ⇒ y = y\' + 2',
    steps: [
      'Untuk titik P(-1, 4): x\' = -1 + 3 = 2 dan y\' = 4 - 2 = 2, sehingga bayangannya adalah P\'(2, 2).',
      'Untuk persamaan garis y = 2x + 1, nyatakan x dan y dalam x\' dan y\': x = x\' - 3 dan y = y\' + 2.',
      'Substitusikan ke y = 2x + 1: y\' + 2 = 2(x\' - 3) + 1.',
      'Sederhanakan: y\' + 2 = 2x\' - 6 + 1 ⇒ y\' = 2x\' - 7.'
    ],
    finalAnswer: 'P\'(2, 2) dan persamaan bayangan garis y = 2x - 7',
    graph: { orig: '2*x + 1', trans: '2*x - 7', caption: 'y = 2x + 1 (biru) → y = 2x - 7 (merah)' },
    simPreset: { mode: 'translasi', objType: 'function', expr: '2*x + 1', params: { tx: 3, ty: -2 } }
  },
  {
    id: 2,
    topic: 'Translasi',
    difficulty: 'Mudah',
    title: 'Translasi Grafik Fungsi Kuadrat oleh Vektor T(a, b)',
    question: 'Tentukan persamaan fungsi hasil translasi grafik f(x) = x² oleh vektor T(2, -3), serta tentukan koordinat titik puncak barunya!',
    formula: 'g(x) = f(x - a) + b',
    steps: [
      'Diketahui a = 2 (geser kanan 2 satuan) dan b = -3 (geser bawah 3 satuan).',
      'Substitusikan ke rumus g(x) = f(x - a) + b: g(x) = (x - 2)² + (-3) = (x - 2)² - 3.',
      'Jika diuraikan: g(x) = x² - 4x + 4 - 3 = x² - 4x + 1.',
      'Titik puncak awal (0, 0) bergeser oleh T(2, -3) menjadi (0 + 2, 0 - 3) = (2, -3).'
    ],
    finalAnswer: 'g(x) = (x - 2)² - 3 = x² - 4x + 1 dengan puncak (2, -3)',
    graph: { orig: 'x^2', trans: '(x-2)^2 - 3', caption: 'f(x) = x² → g(x) = (x - 2)² - 3' },
    simPreset: { mode: 'translasi', objType: 'function', expr: 'x^2', params: { tx: 2, ty: -3 } }
  },
  {
    id: 3,
    topic: 'Translasi',
    difficulty: 'Sedang',
    title: 'Menentukan Vektor Translasi dari Dua Persamaan Parabola',
    question: 'Grafik fungsi f(x) = x² - 2x + 5 ditranslasikan oleh T(a, b) menghasilkan g(x) = x² - 6x + 7. Tentukan nilai a dan b!',
    formula: 'Ubah ke bentuk puncak y = (x - p)² + q, lalu a = p₂ - p₁ dan b = q₂ - q₁',
    steps: [
      'Ubah f(x) ke bentuk kuadrat sempurna: f(x) = (x - 1)² + 4 ⇒ titik puncak P₁(1, 4).',
      'Ubah g(x) ke bentuk kuadrat sempurna: g(x) = (x - 3)² - 2 ⇒ titik puncak P₂(3, -2).',
      'Hitung vektor translasi dari P₁ ke P₂: a = 3 - 1 = 2 dan b = -2 - 4 = -6.',
      'Verifikasi: f(x - 2) - 6 = ((x - 2) - 1)² + 4 - 6 = (x - 3)² - 2 = x² - 6x + 7 (cocok).'
    ],
    finalAnswer: 'a = 2 dan b = -6, atau T(2, -6)',
    graph: { orig: 'x^2 - 2*x + 5', trans: 'x^2 - 6*x + 7', caption: 'Puncak (1,4) → (3,-2) oleh T(2,-6)' },
    simPreset: { mode: 'translasi', objType: 'function', expr: 'x^2 - 2*x + 5', params: { tx: 2, ty: -6 } }
  },
  {
    id: 4,
    topic: 'Refleksi',
    difficulty: 'Mudah',
    title: 'Refleksi Grafik Fungsi Nilai Mutlak terhadap Sumbu-X dan Sumbu-Y',
    question: 'Diketahui f(x) = |x - 2| + 1. Tentukan persamaan bayangannya jika direfleksikan terhadap: (a) Sumbu-X, dan (b) Sumbu-Y.',
    formula: 'Sumbu-X: g(x) = -f(x) ; Sumbu-Y: h(x) = f(-x)',
    steps: [
      '(a) Refleksi terhadap Sumbu-X: g(x) = -f(x) = -(|x - 2| + 1) = -|x - 2| - 1.',
      '(b) Refleksi terhadap Sumbu-Y: h(x) = f(-x) = |-x - 2| + 1 = |-(x + 2)| + 1 = |x + 2| + 1.',
      'Titik sudut awal (2, 1) berpindah menjadi (2, -1) pada Sumbu-X dan (-2, 1) pada Sumbu-Y.'
    ],
    finalAnswer: '(a) g(x) = -|x - 2| - 1 ; (b) h(x) = |x + 2| + 1',
    graph: { orig: 'abs(x-2) + 1', trans: '-abs(x-2) - 1', caption: 'Refleksi Sumbu-X: |x-2|+1 → -|x-2|-1' },
    simPreset: { mode: 'refleksi', objType: 'function', expr: 'abs(x-2) + 1', params: { refType: 'x-axis' } }
  },
  {
    id: 5,
    topic: 'Refleksi',
    difficulty: 'Sedang',
    title: 'Refleksi Fungsi Kuadrat terhadap Garis Vertikal x = h',
    question: 'Tentukan persamaan bayangan fungsi f(x) = (x + 1)² - 2 jika direfleksikan terhadap garis x = 2!',
    formula: 'Refleksi x = h: g(x) = f(2h - x)',
    steps: [
      'Diketahui garis cermin x = 2 sehingga h = 2, maka x = 2(2) - x\' = 4 - x\'.',
      'Substitusikan x = 4 - x\' ke persamaan f(x): g(x) = ((4 - x) + 1)² - 2 = (5 - x)² - 2.',
      'Karena (5 - x)² = (x - 5)², diperoleh g(x) = (x - 5)² - 2 = x² - 10x + 23.',
      'Periksa puncak: (-1, -2) dicerminkan ke x = 2 menjadi (2(2) - (-1), -2) = (5, -2).'
    ],
    finalAnswer: 'g(x) = (x - 5)² - 2 = x² - 10x + 23',
    graph: { orig: '(x+1)^2 - 2', trans: '(x-5)^2 - 2', caption: 'Refleksi terhadap garis x = 2' },
    simPreset: { mode: 'refleksi', objType: 'function', expr: '(x+1)^2 - 2', params: { refType: 'x-h', refH: 2 } }
  },
  {
    id: 6,
    topic: 'Dilatasi',
    difficulty: 'Sedang',
    title: 'Perbandingan Dilatasi Vertikal vs Dilatasi Horizontal pada Fungsi Trigonometri',
    question: 'Grafik f(x) = sin(x) mengalami: (a) dilatasi vertikal skala k = 3, dan (b) dilatasi horizontal skala k = 0,5. Tentukan persamaan keduanya dan dampaknya terhadap amplitudo serta periode!',
    formula: 'Vertikal: g(x) = k·f(x) ; Horizontal: h(x) = f(x / k)',
    steps: [
      '(a) Dilatasi vertikal skala k = 3: g(x) = 3 · sin(x). Amplitudo membesar 3 kali lipat menjadi 3, periode tetap 2π.',
      '(b) Dilatasi horizontal skala k = 0,5: h(x) = sin(x / 0,5) = sin(2x).',
      'Pada h(x) = sin(2x), amplitudo tetap 1 namun grafik menyusut secara horizontal sehingga periodenya menjadi ½ × 2π = π.'
    ],
    finalAnswer: '(a) g(x) = 3 sin(x) ; (b) h(x) = sin(2x)',
    graph: { orig: 'sin(x)', trans: '3*sin(x)', caption: 'Dilatasi vertikal sin(x) → 3 sin(x)' },
    simPreset: { mode: 'dilatasi', objType: 'function', expr: 'sin(x)', params: { dilMode: 'vertikal', dilK: 3 } }
  },
  {
    id: 7,
    topic: 'Dilatasi',
    difficulty: 'Menantang',
    title: 'Dilatasi Garis dengan Pusat P(a, b) ≠ (0, 0)',
    question: 'Garis y = 2x - 1 didilatasikan dengan pusat P(1, 3) dan faktor skala k = 2. Tentukan persamaan garis bayangannya!',
    formula: 'x\' = a + k(x - a), y\' = b + k(y - b)',
    steps: [
      'Dengan pusat (1, 3) dan k = 2: x\' = 1 + 2(x - 1) = 2x - 1 ⇒ x = (x\' + 1) / 2.',
      'Untuk y: y\' = 3 + 2(y - 3) = 2y - 3 ⇒ y = (y\' + 3) / 2.',
      'Substitusikan ke y = 2x - 1: (y\' + 3)/2 = 2((x\' + 1)/2) - 1 = x\' + 1 - 1 = x\'.',
      'Kalikan kedua ruas dengan 2: y\' + 3 = 2x\' ⇒ y\' = 2x\' - 3.'
    ],
    finalAnswer: 'y = 2x - 3 (gradien tetap 2, bergeser menjauhi pusat P(1,3))',
    graph: { orig: '2*x - 1', trans: '2*x - 3', caption: 'Dilatasi y = 2x - 1 pusat (1,3), k = 2' },
    simPreset: { mode: 'dilatasi', objType: 'function', expr: '2*x - 1', params: { dilMode: 'seragam', dilK: 2, dilCx: 1, dilCy: 3 } }
  },
  {
    id: 8,
    topic: 'Rotasi',
    difficulty: 'Sedang',
    title: 'Rotasi Garis Linear 90° Berlawanan Arah Jarum Jam terhadap O(0,0)',
    question: 'Tentukan persamaan bayangan garis y = 2x - 4 apabila dirotasikan sebesar +90° (berlawanan arah jarum jam) terhadap pusat O(0,0)!',
    formula: 'R[O, +90°]: x\' = -y, y\' = x ⇒ x = y\', y = -x\'',
    steps: [
      'Dari aturan rotasi +90° terhadap O(0,0) diperoleh x\' = -y dan y\' = x.',
      'Nyatakan variabel lama: x = y\' dan y = -x\'.',
      'Substitusikan ke y = 2x - 4: -x\' = 2y\' - 4.',
      'Selesaikan untuk y\': 2y\' = -x\' + 4 ⇒ y\' = -0,5x\' + 2.'
    ],
    finalAnswer: 'y = -0,5x + 2 (tegak lurus garis asal karena m₁·m₂ = 2 × (-0,5) = -1)',
    graph: { orig: '2*x - 4', trans: '-0.5*x + 2', caption: 'Rotasi +90°: y = 2x - 4 → y = -0,5x + 2' },
    simPreset: { mode: 'rotasi', objType: 'function', expr: '2*x - 4', params: { rotAngle: 90, rotCx: 0, rotCy: 0 } }
  },
  {
    id: 9,
    topic: 'Rotasi',
    difficulty: 'Menantang',
    title: 'Rotasi 90° Parabola y = x² - 1 dan Interpretasi Kurva Implisit',
    question: 'Kurva parabola y = x² - 1 dirotasikan sebesar 90° searah jarum jam (-90°) terhadap O(0,0). Tentukan persamaan kurva bayangannya dan jelaskan apakah hasilnya masih merupakan fungsi y = g(x)!',
    formula: 'R[O, -90°]: x\' = y, y\' = -x ⇒ x = -y\', y = x\'',
    steps: [
      'Aturan rotasi -90° (searah jarum jam): x\' = y dan y\' = -x.',
      'Diperoleh substitusi balik: y = x\' dan x = -y\'.',
      'Substitusikan ke y = x² - 1: x\' = (-y\')² - 1 ⇒ x = y² - 1.',
      'Untuk x = 3, terdapat dua nilai y yaitu y = 2 dan y = -2. Karena melanggar uji garis vertikal, kurva bayangan BUKAN fungsi eksplisit y = g(x), melainkan persamaan implisit x = y² - 1.'
    ],
    finalAnswer: 'x = y² - 1 (kurva implisit, bukan fungsi y terhadap x)',
    simPreset: { mode: 'rotasi', objType: 'function', expr: 'x^2 - 1', params: { rotAngle: -90, rotCx: 0, rotCy: 0 } }
  },
  {
    id: 10,
    topic: 'Kombinasi',
    difficulty: 'Menantang',
    title: 'Komposisi 3 Transformasi dan Pengaruh Urutan Pengerjaan',
    question: 'Fungsi f(x) = x² dikenai urutan transformasi: (1) Translasi T(1, 0), (2) Dilatasi vertikal k = 2, lalu (3) Refleksi terhadap sumbu-X dan digeser ke atas 4 satuan. Tentukan persamaan akhir dan bandingkan jika Refleksi dilakukan sebelum Translasi vertikal!',
    formula: 'Tahap demi tahap: f → f₁ → f₂ → f₃',
    steps: [
      'Tahap 1 (Translasi T(1, 0)): f₁(x) = (x - 1)².',
      'Tahap 2 (Dilatasi vertikal k = 2): f₂(x) = 2(x - 1)².',
      'Tahap 3 (Refleksi Sumbu-X lalu T(0, 4)): f₃(x) = -2(x - 1)² + 4 = -2x² + 4x + 2.',
      'Bandingkan jika T(0, 4) dilakukan sebelum Refleksi Sumbu-X: 2(x-1)² + 4 → -[2(x-1)² + 4] = -2(x-1)² - 4. Hasil berbeda 8 satuan secara vertikal!'
    ],
    finalAnswer: 'h(x) = -2(x - 1)² + 4 = -2x² + 4x + 2',
    graph: { orig: 'x^2', trans: '-2*(x-1)^2 + 4', caption: 'Kombinasi: x² → -2(x - 1)² + 4' },
    simPreset: { mode: 'kombinasi', objType: 'function', expr: 'x^2' }
  }
];
