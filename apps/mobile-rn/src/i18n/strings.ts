export type Language = 'id' | 'en';

const enDict: Record<string, string> = {
  // Welcome & Onboarding
  'UNESA · KELOMPOK 11 BIG DATA': 'UNESA · GROUP 11 BIG DATA',
  'Setiap repetisi,': 'Every repetition,',
  'lebih presisi.': 'more precise.',
  'Analisis sudut sendi dan kedalaman Push-up, Sit-up, serta Squat secara real-time dari kamera ponsel.':
    'Analyze joint angles and depth for Push-ups, Sit-ups, and Squats in real time from your phone camera.',
  'Mulai latihan': 'Start workout',
  'Sudah punya akun?': 'Already have an account?',
  'Masuk di sini': 'Sign in here',

  // Auth & Password Recovery
  'MASUK AKUN': 'ACCOUNT SIGN IN',
  'REGISTRASI PENGGUNA': 'CREATE ACCOUNT',
  'Masuk ke akunmu': 'Sign in to your account',
  'Buat akun baru': 'Create a new account',
  'Lanjutkan latihan dan pantau riwayat evaluasi posturmu.':
    'Continue your workouts and review your posture evaluation history.',
  'Simpan profil latihanmu secara lokal di perangkat ini.':
    'Save your workout profile locally on this device.',
  'Nama lengkap': 'Full name',
  'Masukkan nama lengkap': 'Enter your full name',
  'Email': 'Email',
  'Kata sandi': 'Password',
  'Minimal 8 karakter': 'At least 8 characters',
  'Program studi': 'Study program',
  'Ingat sesi masuk': 'Keep me signed in',
  'Lupa kata sandi?': 'Forgot password?',
  'Saya menyetujui': 'I agree to the',
  'Ketentuan Penggunaan & Privasi Data': 'Terms of Use & Data Privacy',
  'Masuk': 'Sign in',
  'Buat Akun': 'Create Account',
  'Belum punya akun?': "Don't have an account?",
  'Daftar': 'Register',
  'Masuk tanpa akun (Mode Tamu)': 'Continue as Guest',
  'Lengkapi nama, email valid, dan kata sandi minimal 8 karakter.':
    'Enter your name, a valid email, and a password of at least 8 characters.',
  'Setujui ketentuan penggunaan terlebih dahulu.': 'Please accept the terms of use first.',
  'BANTUAN AKUN': 'ACCOUNT RECOVERY',
  'Atur ulang sandi': 'Reset password',
  'Kirim instruksi pemulihan': 'Save recovery request',
  'Kembali ke halaman masuk': 'Back to sign in',
  'Permintaan dicatat': 'Recovery noted',
  'Akun SKELIO disimpan secara lokal di perangkat ini. Masuk kembali dengan email Anda untuk memperbarui sesi.':
    'Your SKELIO profile is stored locally on this device. Sign in again with your email to refresh access.',
  'Masukkan email akun SKELIO yang terdaftar di perangkat ini.':
    'Enter the SKELIO email registered on this device.',

  // Home
  'Selamat berlatih,': 'Ready to train,',
  'RENTETAN LATIHAN': 'ACTIVE STREAK',
  'Konsistensi mingguan': 'Weekly consistency',
  'Belum ada sesi minggu ini. Mulai 1 set latihan hari ini.':
    'No sessions yet this week. Complete 1 workout set today.',
  'Aktif berlatih pada minggu berjalan.': 'Active workout streak this week.',
  'HARI': 'DAYS',
  'PILIH GERAKAN': 'SELECT EXERCISE',
  'Mulai analisis': 'Start analysis',
  'Buka kamera': 'Open camera',
  'LATIHAN UTAMA': 'PRIMARY EXERCISE',
  'Evaluasi Push-up': 'Push-up Evaluation',
  'Deteksi sudut siku (90° hingga 150°) dan kelurusan punggung':
    'Real-time elbow flexion (90° to 150°) and trunk alignment check',
  'Tubuh bawah': 'Lower body',
  'Tubuh atas': 'Upper body',
  'Otot inti': 'Core',
  '7 HARI TERAKHIR': 'LAST 7 DAYS',
  'Ringkasan sesi nyata': 'Recorded session summary',
  'Menit latihan': 'Training minutes',
  'Akurasi bersih': 'Clean rep accuracy',
  'Belum ada data 7 hari terakhir. Selesaikan satu sesi di tab Analisis untuk mengisi metrik ini.':
    'No workouts recorded in the last 7 days. Finish a session in the Analyze tab to populate these metrics.',

  // Bottom Navigation
  'Beranda': 'Home',
  'Analisis': 'Analyze',
  'Riwayat': 'History',
  'Profil': 'Profile',

  // Analyze Screen
  'ANALISIS REAL-TIME': 'REAL-TIME ANALYSIS',
  'TERHUBUNG': 'LIVE',
  'MENGHUBUNGKAN': 'CONNECTING',
  'TERPUTUS': 'OFFLINE',
  'Skeleton ON': 'Skeleton ON',
  'Skeleton OFF': 'Skeleton OFF',
  'Depan': 'Front',
  'Belakang': 'Back',
  'Server IP': 'Server IP',
  'Server': 'Server',
  'Lokal (HP)': 'On-Device',
  'MEMUAT MODEL': 'LOADING MODEL',
  'ERROR LOKAL': 'LOCAL ERROR',
  'Gagal memuat model lokal': 'Failed to load local model',
  'Atur Engine': 'Configure Engine',
  'TERKUNCI': 'LOCKED',
  'Ketuk badan untuk kunci target': 'Tap a person to lock target',
  'Lepas kunci target': 'Release target lock',
  'Panel': 'Panel',
  'Layar Penuh': 'Fullscreen',
  'Izin kamera diperlukan': 'Camera permission required',
  'SKELIO membutuhkan akses kamera untuk mengevaluasi sudut sendi secara langsung.':
    'SKELIO needs camera access to evaluate your joint angles in real time.',
  'Izinkan Kamera': 'Allow Camera',
  'Kamera tidak ditemukan pada perangkat ini.': 'No camera device detected on this phone.',
  'Belum terhubung ke Server Pose': 'Pose server not connected',
  'Jalankan run_skelio.bat (Mode 1: Server API) di laptop, lalu pastikan alamat WebSocket sesuai.':
    'Run run_skelio.bat (Mode 1: API Server) on your laptop and verify the WebSocket address.',
  'Atur Server IP': 'Configure Server IP',
  'Sudut': 'Angle',
  'Postur': 'Posture',
  'Tahap': 'Stage',
  'REPETISI': 'REPS',
  'Bersih': 'Clean',
  'KEDALAMAN': 'DEPTH',
  'POSTUR': 'FORM',
  'JENIS LATIHAN': 'EXERCISE MODE',
  'Postur baik': 'Clean posture',
  'Koreksi postur': 'Posture check',
  'Posisikan seluruh tubuh terlihat di dalam bingkai kamera.':
    'Position your full body clearly inside the camera frame.',
  'Baik': 'Good',
  'Perbaiki': 'Adjust',
  'Mulai Analisis': 'Start Session',
  'Selesai & Simpan': 'Finish & Save',
  'Ulang 0': 'Reset 0',
  'Alamat Server WebSocket': 'WebSocket Server Address',
  'Pastikan ponsel dan laptop berada di jaringan Wi-Fi yang sama (atau gunakan kabel USB dengan adb reverse ke 127.0.0.1).':
    'Ensure phone and laptop share the same Wi-Fi network (or use USB cable with adb reverse to 127.0.0.1).',
  'Batal': 'Cancel',
  'Simpan & Hubungkan': 'Save & Connect',

  // History & Analytics
  'PROGRES LATIHAN': 'WORKOUT LOG',
  'AKTIVITAS TERCATAT': 'RECORDED SESSIONS',
  'sesi': 'sessions',
  'Dihitung dari latihan nyata': 'Computed from completed sets',
  'Lihat grafik analitik': 'Open analytics breakdown',
  'Daftar sesi': 'Session history',
  'Semua': 'All',
  'Filter': 'Filter',
  'Belum ada riwayat latihan': 'No workout sessions yet',
  'Tekan tombol Mulai Analisis di tab Analisis, lakukan minimal 1 repetisi, lalu tekan Selesai & Simpan.':
    'Tap Start Session in the Analyze tab, complete at least 1 repetition, then tap Finish & Save.',
  'SKOR': 'SCORE',
  'DETAIL AKTIVITAS': 'WORKOUT ANALYTICS',
  'Statistik latihan': 'Workout statistics',
  '7 Sesi Terakhir': 'Last 7 Sets',
  '30 Hari': '30 Days',
  '90 Hari': '90 Days',
  'Repetisi per periode': 'Repetitions in period',
  'Total latihan': 'Total sessions',
  'Total repetisi': 'Total reps',
  'Rata-rata skor': 'Average score',
  'Repetisi bersih': 'Clean reps',
  'DISTRIBUSI GERAKAN': 'EXERCISE BREAKDOWN',
  'Hapus semua riwayat': 'Clear workout history',

  // Session Detail
  'Hasil analisis': 'Session report',
  'POSTUR KESELURUHAN': 'OVERALL BIOMECHANICS',
  'Sangat baik': 'Consistent form',
  'Perlu koreksi form': 'Form adjustment needed',
  'DURASI': 'DURATION',
  'AKURASI': 'ACCURACY',
  'SUDUT SENDI': 'PRIMARY ANGLE',
  'Waktu aktif': 'Active time',
  'Rasio bersih': 'Clean ratio',
  'Rentang kerja': 'Working angle',
  'CATATAN BIOMEKANIKA': 'BIOMECHANICAL NOTES',
  'Pertahankan postur tubuhmu': 'Maintain your alignment',
  'Fokus perbaikan set berikutnya': 'Focus for next set',
  'Latihan lagi': 'Start another set',

  // Profile, Notifications, Settings, Help, About
  'AKUN SAYA': 'MY PROFILE',
  'PENGGUNA LOKAL · 2026': 'LOCAL PROFILE · 2026',
  'Total sesi': 'Total sets',
  'Total reps': 'Total reps',
  'Rata skor': 'Avg score',
  'Edit profil': 'Edit profile',
  'Pengaturan aplikasi': 'App settings',
  'Bantuan SKELIO': 'SKELIO help',
  'Tentang tim pengembang': 'Development team',
  'Keluar akun': 'Sign out',
  'PEMBARUAN LATIHAN': 'SESSION UPDATES',
  'Notifikasi': 'Notifications',
  'Belum ada notifikasi latihan': 'No session notifications yet',
  'Setiap sesi latihan yang Anda simpan akan tercatat otomatis di halaman ini.':
    'Every workout session you finish and save will appear here automatically.',
  'INFORMASI PRIBADI': 'PERSONAL PROFILE',
  'Simpan perubahan': 'Save changes',
  'Profil berhasil diperbarui.': 'Profile saved.',
  'PREFERENSI APLIKASI': 'APP SETTINGS',
  'Pengaturan': 'Settings',
  'UMPAN BALIK LATIHAN': 'WORKOUT FEEDBACK',
  'Suara pelatih (TTS)': 'Voice coach (TTS)',
  'Ucapkan hitungan repetisi dan peringatan postur secara langsung':
    'Speak repetition counts and posture cues aloud during sets',
  'Getaran repetisi': 'Repetition haptics',
  'Getar singkat saat repetisi valid tercatat':
    'Vibrate briefly whenever a repetition is counted',
  'KONEKSI & BAHASA': 'CONNECTION & LANGUAGE',
  'Bahasa antarmuka': 'Interface language',
  'PUSAT INFORMASI': 'HELP & GUIDE',
  'Bantuan': 'Help',
  'Pertanyaan penggunaan': 'Usage questions',
  'Bagaimana cara menghubungkan kamera HP ke server AI?':
    'How do I connect my phone camera to the pose server?',
  'Jalankan run_skelio.bat (pilih Mode 1: Server API Android) di laptop. Salin alamat ws://IP:8000/ws/pose yang muncul ke menu Server IP di aplikasi ini.':
    'Run run_skelio.bat (choose Mode 1: Android API Server) on your laptop. Copy the displayed ws://IP:8000/ws/pose address into Server IP in this app.',
  'Mengapa repetisi belum bertambah saat bergerak?':
    'Why are my repetitions not incrementing?',
  'Pastikan seluruh tubuh (bahu, pinggul, lutut, hingga pergelangan kaki) masuk ke bingkai kamera dan tekukan sendi melewati ambang kedalaman (siku < 90° untuk Push-up, lutut < 95° untuk Squat).':
    'Make sure your full body (shoulder, hip, knee, and ankle) stays inside the frame and joint flexion reaches the target threshold (elbow < 90° for Push-ups, knee < 95° for Squats).',
  'Di mana data riwayat latihan saya disimpan?':
    'Where is my workout history stored?',
  'Seluruh profil dan riwayat sesi disimpan secara lokal di memori aplikasi ponsel Anda dan dapat dihapus kapan saja melalui menu Statistik.':
    'Your profile and session history are stored locally on your phone and can be cleared anytime from the Analytics screen.',
  'Hubungi tim SKELIO': 'Contact SKELIO team',
  'Kelompok 11 Big Data UNESA': 'Group 11 Big Data UNESA',
  'TIM PENGEMBANG': 'DEVELOPMENT TEAM',
  'Tim di balik SKELIO': 'The team behind SKELIO',
  'SKELIO dikembangkan oleh Kelompok 11 untuk mata kuliah Big Data, Program Studi S1 Teknik Informatika, Universitas Negeri Surabaya (2026).':
    'SKELIO was built by Group 11 for the Big Data course, Undergraduate Informatics Program, Universitas Negeri Surabaya (2026).',
  'ANGGOTA KELOMPOK 11': 'GROUP 11 MEMBERS',
  'Dosen pembimbing': 'Academic advisor',
  'Tutup': 'Close',
  'PIN/token server ditolak': 'Server PIN/token rejected',
  'TOKEN DITOLAK': 'TOKEN REJECTED',
};

export function translate(language: Language, key: string): string {
  if (language === 'en') {
    return enDict[key] ?? key;
  }
  return key;
}
