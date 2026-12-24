import type { AppLanguage } from '../engine/types.ts';

type NonThaiLang = Exclude<AppLanguage, 'th'>;
type TranslationTuple = readonly [
  en: string,
  ja: string,
  ko: string,
  zh: string,
  vi: string,
  id: string,
  es: string
];

const LANG_INDEX: Record<NonThaiLang, number> = {
  en: 0,
  ja: 1,
  ko: 2,
  zh: 3,
  vi: 4,
  id: 5,
  es: 6,
};

/**
 * Exact platform/studio/HUD UI phrase dictionary mapped from Thai source strings.
 * Order of tuple: [en, ja, ko, zh, vi, id, es].
 * Only exact matches (or explicit safe UI regex patterns) are translated so
 * player chat messages and creator-authored custom UI are never altered.
 */
const EXACT_UI_PHRASES: Record<string, TranslationTuple> = {
  // GameLobby & Common Chrome
  'เลื่อนซ้าย': ['Scroll left', '左へスクロール', '왼쪽으로 스크롤', '向左滚动', 'Cuộn trái', 'Gulir kiri', 'Desplazar a la izquierda'],
  'เลื่อนขวา': ['Scroll right', '右へスクロール', '오른쪽으로 스크롤', '向右滚动', 'Cuộn phải', 'Gulir kanan', 'Desplazar a la derecha'],
  'ล้าง': ['Clear', 'クリア', '지우기', '清除', 'Xóa', 'Hapus', 'Limpiar'],
  'แถบนำทางหลัก': ['Main navigation', 'メインナビゲーション', '기본 탐색', '主导航', 'Điều hướng chính', 'Navigasi utama', 'Navegación principal'],
  'ปิดรายละเอียดเกม': ['Close game details', 'ゲーム詳細を閉じる', '게임 세부정보 닫기', '关闭游戏详情', 'Đóng chi tiết trò chơi', 'Tutup detail game', 'Cerrar detalles del juego'],
  'ปิด': ['Close', '閉じる', '닫기', '关闭', 'Đóng', 'Tutup', 'Cerrar'],
  'เข้าใจแล้ว': ['Got it', 'わかりました', '확인했습니다', '知道了', 'Đã hiểu', 'Mengerti', 'Entendido'],
  'ม.': ['m', 'm', 'm', '米', 'm', 'm', 'm'],

  // InspectorPanel material presets & placeholders
  'ด้าน': ['Matte', 'マット', '무광', '哑光', 'Mờ', 'Doff', 'Mate'],
  'พลาสติก': ['Plastic', 'プラスチック', '플라스틱', '塑料', 'Nhựa', 'Plastik', 'Plástico'],
  'โลหะ': ['Metal', 'メタル', '금속', '金属', 'Kim loại', 'Logam', 'Metal'],
  'มันวาว': ['Glossy', '光沢', '유광', '光泽', 'Bóng', 'Mengilap', 'Brillante'],
  'กระจก': ['Glass', 'ガラス', '유리', '玻璃', 'Kính', 'Kaca', 'Vidrio'],
  'เรืองแสง': ['Neon', 'ネオン', '네온', '霓虹', 'Neon', 'Neon', 'Neón'],
  'ไม้': ['Wood', '木製', '나무', '木头', 'Gỗ', 'Kayu', 'Madera'],
  'คอนกรีต': ['Concrete', 'コンクリート', '콘크리트', '混凝土', 'Bê tông', 'Beton', 'Concreto'],
  'ผ้า': ['Fabric', '布', '천', '布料', 'Vải', 'Kain', 'Tela'],
  'เช่น Wave': ['e.g. Wave', '例: Wave', '예: Wave', '例如 Wave', 'VD: Wave', 'mis. Wave', 'p. ej. Wave'],

  // DownloadCenterButtons
  'ไม่สามารถสร้างไฟล์ดาวน์โหลดได้ในขณะนี้': [
    'Unable to generate download file right now',
    '現在ダウンロードファイルを生成できません',
    '지금 다운로드 파일을 생성할 수 없습니다',
    '当前无法生成下载文件',
    'Không thể tạo tệp tải xuống lúc này',
    'Tidak dapat membuat file unduhan saat ini',
    'No se puede generar el archivo de descarga ahora mismo',
  ],
  'ดาวน์โหลดไม่สำเร็จ กรุณาลองใหม่อีกครั้ง': [
    'Download failed. Please try again.',
    'ダウンロードに失敗しました。もう一度お試しください。',
    '다운로드 실패. 다시 시도해 주세요.',
    '下载失败，请重试。',
    'Tải xuống thất bại. Vui lòng thử lại.',
    'Unduhan gagal. Silakan coba lagi.',
    'Error al descargar. Inténtalo de nuevo.',
  ],
  'กำลังแพ็กไฟล์ ZIP...': ['Packaging ZIP...', 'ZIPをパッケージ中...', 'ZIP 압축 중...', '正在打包 ZIP...', 'Đang nén tệp ZIP...', 'Mengemas ZIP...', 'Empaquetando ZIP...'],
  'ดาวน์โหลดสำหรับคอม (.zip)': ['Download for PC (.zip)', 'PC版をダウンロード (.zip)', 'PC용 다운로드 (.zip)', '下载电脑版 (.zip)', 'Tải cho PC (.zip)', 'Unduh untuk PC (.zip)', 'Descargar para PC (.zip)'],
  'ดาวน์โหลดสำหรับมือถือ (Android / APK)': [
    'Download for Mobile (Android / APK)',
    'モバイル版ダウンロード (Android / APK)',
    '모바일 다운로드 (Android / APK)',
    '下载手机版 (Android / APK)',
    'Tải cho di động (Android / APK)',
    'Unduh untuk Ponsel (Android / APK)',
    'Descargar para móvil (Android / APK)',
  ],
  'ดาวน์โหลดและติดตั้งบนมือถือ': ['Download & Install on Mobile', 'モバイルへのダウンロードとインストール', '모바일 다운로드 및 설치', '下载并安装到手机', 'Tải và cài đặt trên di động', 'Unduh & Pasang di Ponsel', 'Descargar e instalar en móvil'],
  'วิธีที่ 1: ติดตั้งเป็นแอพบนมือถือทันที (แนะนำ)': [
    'Method 1: Install instantly as a mobile app (Recommended)',
    '方法1: モバイルアプリとしてすぐインストール（推奨）',
    '방법 1: 모바일 앱으로 즉시 설치 (권장)',
    '方式 1：立即安装为手机应用（推荐）',
    'Cách 1: Cài ngay thành ứng dụng di động (Khuyên dùng)',
    'Cara 1: Pasang langsung sebagai aplikasi seluler (Disarankan)',
    'Método 1: Instalar al instante como app móvil (Recomendado)',
  ],
  'ใช้งานเต็มจอเหมือนแอพจริง ไม่ต้องแปลงไฟล์ (ใช้ได้ทั้ง Android และ iPhone เมื่อเปิดผ่านลิงก์เว็บที่เผยแพร่แล้ว)': [
    'Runs fullscreen like a native app without converting files (works on Android and iPhone via the published web link).',
    'ファイル変換なしでネイティブアプリのように全画面動作（公開WebリンクからAndroid / iPhoneで利用可）。',
    '파일 변환 없이 실제 앱처럼 전체 화면 실행 (게시된 웹 링크에서 Android 및 iPhone 지원).',
    '无需转换文件即可像原生应用一样全屏运行（通过发布后的网页链接支持 Android 和 iPhone）。',
    'Chạy toàn màn hình như ứng dụng thật, không cần chuyển tệp (hỗ trợ Android & iPhone qua liên kết web đã xuất bản).',
    'Berjalan layar penuh seperti aplikasi asli tanpa konversi file (berfungsi di Android & iPhone via tautan web publik).',
    'Funciona en pantalla completa como una app nativa sin convertir archivos (Android e iPhone mediante el enlace web publicado).',
  ],
  'วิธีที่ 2: ดาวน์โหลดชุดสร้างไฟล์ .apk (Android Studio / Capacitor)': [
    'Method 2: Download .apk build kit (Android Studio / Capacitor)',
    '方法2: .apkビルドキットをダウンロード (Android Studio / Capacitor)',
    '방법 2: .apk 빌드 키트 다운로드 (Android Studio / Capacitor)',
    '方式 2：下载 .apk 构建包（Android Studio / Capacitor）',
    'Cách 2: Tải bộ dựng tệp .apk (Android Studio / Capacitor)',
    'Cara 2: Unduh paket build .apk (Android Studio / Capacitor)',
    'Método 2: Descargar kit de compilación .apk (Android Studio / Capacitor)',
  ],
  'กำลังแพ็กชุดสร้าง APK...': ['Packaging APK build kit...', 'APKビルドキット作成中...', 'APK 빌드 키트 압축 중...', '正在打包 APK 构建包...', 'Đang nén bộ dựng APK...', 'Mengemas kit APK...', 'Empaquetando kit APK...'],
  'ดาวน์โหลดชุดสร้าง APK (.zip)': ['Download APK Build Kit (.zip)', 'APKビルドキット (.zip) をダウンロード', 'APK 빌드 키트 다운로드 (.zip)', '下载 APK 构建包 (.zip)', 'Tải bộ dựng APK (.zip)', 'Unduh Kit Build APK (.zip)', 'Descargar kit APK (.zip)'],

  // PWAInstallButton
  'ติดตั้งแอพบนอุปกรณ์นี้แล้ว เปิดใช้งานได้ทันทีจากหน้าจอหลัก': [
    'App installed on this device. Launch it anytime from your home screen.',
    'この端末にインストール済みです。ホーム画面からすぐ起動できます。',
    '이 기기에 앱이 설치되어 있습니다. 홈 화면에서 바로 실행할 수 있습니다.',
    '应用已安装到此设备，可直接从主屏幕启动。',
    'Ứng dụng đã được cài trên thiết bị này. Mở ngay từ màn hình chính.',
    'Aplikasi sudah terpasang di perangkat ini. Buka langsung dari layar utama.',
    'La app está instalada en este dispositivo. Ábrela desde la pantalla de inicio.',
  ],
  'ติดตั้งแอพ': ['Install App', 'アプリをインストール', '앱 설치', '安装应用', 'Cài ứng dụng', 'Pasang Aplikasi', 'Instalar app'],
  'ติดตั้งแอพลงเครื่อง (PC / มือถือ)': ['Install App (PC / Mobile)', 'アプリをインストール (PC / モバイル)', '앱 설치 (PC / 모바일)', '安装应用到设备（电脑 / 手机）', 'Cài ứng dụng (PC / Di động)', 'Pasang Aplikasi (PC / Ponsel)', 'Instalar app (PC / Móvil)'],
  'วิธีติดตั้ง KoraBox Studio': ['How to Install KoraBox Studio', 'KoraBox Studioのインストール方法', 'KoraBox Studio 설치 방법', '如何安装 KoraBox Studio', 'Cách cài đặt KoraBox Studio', 'Cara Memasang KoraBox Studio', 'Cómo instalar KoraBox Studio'],
  '1. กดปุ่มแชร์ (Share) ด้านล่างของ Safari': ['1. Tap the Share button at the bottom of Safari', '1. Safari下部の「共有」ボタンをタップ', '1. Safari 하단의 공유 버튼 누르기', '1. 点击 Safari 底部的“共享”按钮', '1. Nhấn nút Chia sẻ (Share) ở cuối Safari', '1. Ketuk tombol Bagikan (Share) di bawah Safari', '1. Toca el botón Compartir en la parte inferior de Safari'],
  '2. เลื่อนลงแล้วเลือก "เพิ่มไปยังหน้าจอโฮม" (Add to Home Screen)': ['2. Scroll down and select "Add to Home Screen"', '2. 下にスクロールして「ホーム画面に追加」を選択', '2. 아래로 스크롤하여 "홈 화면에 추가" 선택', '2. 向下滚动并选择“添加到主屏幕”', '2. Cuộn xuống chọn "Thêm vào MH chính" (Add to Home Screen)', '2. Gulir ke bawah lalu pilih "Tambahkan ke Layar Utama"', '2. Baja y selecciona "Añadir a pantalla de inicio"'],
  '3. กด "เพิ่ม" จะได้ไอคอน KoraBox บนมือถือพร้อมเล่นทันที': ['3. Tap "Add" to get the KoraBox icon on your home screen', '3. 「追加」を押すとホーム画面にアイコンが追加されます', '3. "추가"를 누르면 홈 화면에 아이콘이 생성됩니다', '3. 点击“添加”，即可在主屏幕看到图标', '3. Nhấn "Thêm" để có biểu tượng KoraBox sẵn sàng chơi', '3. Ketuk "Tambah" untuk menampilkan ikon KoraBox', '3. Pulsa "Añadir" para tener el icono de KoraBox listo'],
  '1. บน PC (Chrome/Edge): กดไอคอน "ติดตั้ง" ทางขวาของแถบที่อยู่เว็บ': ['1. On PC (Chrome/Edge): click the "Install" icon on the right of the address bar', '1. PC（Chrome/Edge）: アドレスバー右側の「インストール」アイコンをクリック', '1. PC(Chrome/Edge): 주소창 오른쪽의 "설치" 아이콘 클릭', '1. 电脑端（Chrome/Edge）：点击地址栏右侧的“安装”图标', '1. Trên PC (Chrome/Edge): nhấn biểu tượng "Cài đặt" ở cuối thanh địa chỉ', '1. Di PC (Chrome/Edge): klik ikon "Pasang" di kanan bilah alamat', '1. En PC (Chrome/Edge): haz clic en el icono "Instalar" a la derecha de la barra de direcciones'],
  '2. บนมือถือ Android: เปิดเมนู ⋮ แล้วเลือก "ติดตั้งแอป" หรือ "เพิ่มลงหน้าจอหลัก"': ['2. On Android: open menu ⋮ and select "Install app" or "Add to Home screen"', '2. Android: メニュー⋮から「アプリをインストール」または「ホーム画面に追加」を選択', '2. Android: 메뉴 ⋮를 열고 "앱 설치" 또는 "홈 화면에 추가" 선택', '2. Android 手机：打开菜单 ⋮，选择“安装应用”或“添加到主屏幕”', '2. Trên Android: mở menu ⋮ rồi chọn "Cài đặt ứng dụng" hoặc "Thêm vào màn hình chính"', '2. Di Android: buka menu ⋮ lalu pilih "Pasang aplikasi" atau "Tambahkan ke layar utama"', '2. En Android: abre el menú ⋮ y elige "Instalar aplicación" o "Añadir a pantalla de inicio"'],
  '3. แอพจะเปิดแบบเต็มจอและแคชฉากเกมให้อัตโนมัติ': ['3. The app opens fullscreen and caches game scenes automatically', '3. 全画面で起動し、シーンを自動でキャッシュします', '3. 앱이 전체 화면으로 열리며 씬을 자동으로 캐시합니다', '3. 应用将以全屏打开并自动缓存游戏场景', '3. Ứng dụng sẽ mở toàn màn hình và tự lưu bộ nhớ đệm', '3. Aplikasi terbuka layar penuh dan menyimpan cache secara otomatis', '3. La app se abre en pantalla completa y guarda las escenas en caché automáticamente'],

  // ResizableFloatingWindow
  'ย่อขนาดหน้าต่าง': ['Restore window', 'ウィンドウを元のサイズに戻す', '창 크기 복원', '还原窗口', 'Thu nhỏ cửa sổ', 'Kembalikan ukuran jendela', 'Restaurar ventana'],
  'ขยายเต็มจอ': ['Maximize window', 'ウィンドウを最大化', '창 최대화', '最大化窗口', 'Phóng to cửa sổ', 'Maksimalkan jendela', 'Maximizar ventana'],
  'คืนขนาดเดิม': ['Restore size', '元のサイズに戻す', '원래 크기로', '还原大小', 'Khôi phục kích thước', 'Kembalikan ukuran', 'Restaurar tamaño'],
  'ขยายพอดีจอ': ['Fit to screen', '画面に合わせる', '화면에 맞춤', '铺满屏幕', 'Phóng vừa màn hình', 'Sesuaikan layar', 'Ajustar a la pantalla'],
  'ปิดหน้าต่าง': ['Close window', 'ウィンドウを閉じる', '창 닫기', '关闭窗口', 'Đóng cửa sổ', 'Tutup jendela', 'Cerrar ventana'],
  'ลากขอบบนเพื่อปรับขนาด': ['Drag top edge to resize', '上端をドラッグしてサイズ変更', '위쪽 테두리를 드래그해 크기 조절', '拖动上边缘调整大小', 'Kéo cạnh trên để đổi kích thước', 'Seret tepi atas untuk ubah ukuran', 'Arrastra el borde superior para redimensionar'],
  'ลากขอบล่างเพื่อปรับขนาด': ['Drag bottom edge to resize', '下端をドラッグしてサイズ変更', '아래쪽 테두리를 드래그해 크기 조절', '拖动下边缘调整大小', 'Kéo cạnh dưới để đổi kích thước', 'Seret tepi bawah untuk ubah ukuran', 'Arrastra el borde inferior para redimensionar'],
  'ลากขอบซ้ายเพื่อปรับขนาด': ['Drag left edge to resize', '左端をドラッグしてサイズ変更', '왼쪽 테두리를 드래그해 크기 조절', '拖动左边缘调整大小', 'Kéo cạnh trái để đổi kích thước', 'Seret tepi kiri untuk ubah ukuran', 'Arrastra el borde izquierdo para redimensionar'],
  'ลากขอบขวาเพื่อปรับขนาด': ['Drag right edge to resize', '右端をドラッグしてサイズ変更', '오른쪽 테두리를 드래그해 크기 조절', '拖动右边缘调整大小', 'Kéo cạnh phải để đổi kích thước', 'Seret tepi kanan untuk ubah ukuran', 'Arrastra el borde derecho para redimensionar'],
  'ลากมุมซ้ายบนเพื่อปรับขนาด': ['Drag top-left corner to resize', '左上隅をドラッグしてサイズ変更', '왼쪽 위 모서리를 드래그해 크기 조절', '拖动左上角调整大小', 'Kéo góc trên trái để đổi kích thước', 'Seret sudut kiri atas untuk ubah ukuran', 'Arrastra la esquina superior izquierda para redimensionar'],
  'ลากมุมขวาบนเพื่อปรับขนาด': ['Drag top-right corner to resize', '右上隅をドラッグしてサイズ変更', '오른쪽 위 모서리를 드래그해 크기 조절', '拖动右上角调整大小', 'Kéo góc trên phải để đổi kích thước', 'Seret sudut kanan atas untuk ubah ukuran', 'Arrastra la esquina superior derecha para redimensionar'],
  'ลากมุมซ้ายล่างเพื่อปรับขนาด': ['Drag bottom-left corner to resize', '左下隅をドラッグしてサイズ変更', '왼쪽 아래 모서리를 드래그해 크기 조절', '拖动左下角调整大小', 'Kéo góc dưới trái để đổi kích thước', 'Seret sudut kiri bawah untuk ubah ukuran', 'Arrastra la esquina inferior izquierda para redimensionar'],
  'ลากมุมขวาล่างเพื่อปรับขนาด': ['Drag bottom-right corner to resize', '右下隅をドラッグしてサイズ変更', '오른쪽 아래 모서리를 드래그해 크기 조절', '拖动右下角调整大小', 'Kéo góc dưới phải để đổi kích thước', 'Seret sudut kanan bawah untuk ubah ukuran', 'Arrastra la esquina inferior derecha para redimensionar'],

  // VirtualThumbstick & AnimationGraphEditor
  'จอยสติ๊กเดิน': ['Movement joystick', '移動ジョイスティック', '이동 조이스틱', '移动摇杆', 'Cần điều khiển di chuyển', 'Joystick gerak', 'Joystick de movimiento'],
  'เหลือง': ['Yellow', '黄', '노란색', '黄色', 'Vàng', 'Kuning', 'Amarillo'],
  'ฟ้า': ['Blue', '青', '파란색', '蓝色', 'Xanh dương', 'Biru', 'Azul'],
  'ยังไม่มีคีย์เฟรมสำหรับกระดูกนี้ — กด V หรือลากที่จับบนหุ่น Rig': [
    'No keyframes for this bone yet — press V or drag a rig handle',
    'このボーンにはまだキーフレームがありません — Vキーまたはリグのハンドルをドラッグ',
    '이 본에 아직 키프레임이 없습니다 — V 키를 누르거나 리그 핸들을 드래그하세요',
    '此骨骼暂无关键帧 — 按 V 或拖动绑定控制器',
    'Chưa có keyframe cho xương này — nhấn V hoặc kéo tay cầm Rig',
    'Belum ada keyframe untuk tulang ini — tekan V atau seret handle Rig',
    'Aún no hay fotogramas clave para este hueso — pulsa V o arrastra el control del Rig',
  ],

  // ChatDrawer UI Chrome (NEVER translates actual player messages or creator announcements)
  'แชตเซิร์ฟเวอร์': ['Server Chat', 'サーバーチャット', '서버 채팅', '服务器聊天', 'Chat máy chủ', 'Chat Server', 'Chat del servidor'],
  'แชตห้อง': ['Room Chat', 'ルームチャット', '방 채팅', '房间聊天', 'Chat phòng', 'Chat Ruang', 'Chat de sala'],
  'ดูรายชื่อผู้เล่นข้ามแพลตฟอร์มในห้อง': ['View cross-platform players in this room', 'ルーム内のプレイヤー一覧を見る', '방 안의 크로스플랫폼 플레이어 보기', '查看房间内跨平台玩家列表', 'Xem danh sách người chơi trong phòng', 'Lihat pemain lintas platform di ruangan', 'Ver jugadores multiplataforma en la sala'],
  'ห้องเต็ม': ['Full', '満員', '가득 참', '已满', 'Đầy', 'Penuh', 'Llena'],
  'ออนไลน์': ['Online', 'オンライン', '온라인', '在线', 'Trực tuyến', 'Online', 'En línea'],
  'กำลังเชื่อม': ['Connecting', '接続中', '연결 중', '连接中', 'Đang kết nối', 'Menghubungkan', 'Conectando'],
  'ออฟไลน์': ['Offline', 'オフライン', '오프라인', '离线', 'Ngoại tuyến', 'Offline', 'Desconectado'],
  'ซ่อนแชต': ['Hide chat', 'チャットを隠す', '채팅 숨기기', '隐藏聊天', 'Ẩn chat', 'Sembunyikan chat', 'Ocultar chat'],
  'ชื่อของคุณ:': ['Your name:', 'あなたの名前:', '내 이름:', '你的名称:', 'Tên của bạn:', 'Nama kamu:', 'Tu nombre:'],
  'มือถือ': ['Mobile', 'モバイル', '모바일', '手机', 'Di động', 'Ponsel', 'Móvil'],
  'เจ้าของเกมปิดระบบแชตอยู่': ['Chat is disabled by the game creator', 'ゲーム制作者によりチャットが無効化されています', '게임 제작자가 채팅을 비활성화했습니다', '游戏作者已禁用聊天', 'Chủ trò chơi đã tắt trò chuyện', 'Chat dinonaktifkan oleh pembuat game', 'El creador desactivó el chat'],
  'กำลังเชื่อมต่อเซิร์ฟเวอร์แชตใหม่...': ['Reconnecting to chat server...', 'チャットサーバーに再接続中...', '채팅 서버에 다시 연결 중...', '正在重新连接聊天服务器...', 'Đang kết nối lại máy chủ chat...', 'Menghubungkan ulang ke server chat...', 'Reconectando al servidor de chat...'],
  'เซิร์ฟเวอร์นี้เต็มแล้ว': ['This server is full', 'このサーバーは満員です', '이 서버는 가득 찼습니다', '此服务器已满', 'Máy chủ này đã đầy', 'Server ini sudah penuh', 'Este servidor está lleno'],
  'ส่งข้อความไม่สำเร็จ': ['Failed to send message', 'メッセージを送信できませんでした', '메시지 전송 실패', '发送消息失败', 'Gửi tin nhắn thất bại', 'Gagal mengirim pesan', 'No se pudo enviar el mensaje'],
  'ผู้สร้างเกมปิดการใช้งานแชตในหน้าตั้งค่าระบบเกม': ['Chat is disabled in this game’s settings', 'ゲーム設定でチャットが無効化されています', '게임 설정에서 채팅이 꺼져 있습니다', '游戏设置中已关闭聊天', 'Chat đã bị tắt trong cài đặt trò chơi', 'Chat dimatikan di pengaturan game', 'El chat está desactivado en la configuración del juego'],
  'ยังไม่มีข้อความ ลองพิมพ์ทักทายแล้วดูกรอบยืนยันส่งในแชตและเหนือหัวตัวละคร': [
    'No messages yet. Say hello and watch it appear above your avatar!',
    'まだメッセージはありません。挨拶してみましょう！',
    '아직 메시지가 없습니다. 인사를 건네 보세요!',
    '暂无消息，发句问候试试看吧！',
    'Chưa có tin nhắn nào. Hãy gửi lời chào nhé!',
    'Belum ada pesan. Sapa pemain lain sekarang!',
    'Aún no hay mensajes. ¡Saluda a los demás jugadores!',
  ],
  'ยืนยันส่งแล้ว': ['Sent', '送信済み', '전송됨', '已发送', 'Đã gửi', 'Terkirim', 'Enviado'],
  'พิมพ์ข้อความแชต...': ['Type a message...', 'メッセージを入力...', '메시지 입력...', '输入聊天消息...', 'Nhập tin nhắn...', 'Ketik pesan...', 'Escribe un mensaje...'],
  'แชตถูกปิด': ['Chat disabled', 'チャット無効', '채팅 비활성화', '聊天已关闭', 'Chat đã tắt', 'Chat nonaktif', 'Chat desactivado'],
  'ส่งข้อความ': ['Send message', '送信', '전송', '发送', 'Gửi', 'Kirim', 'Enviar'],

  // StudioToolbox
  'ทั้งหมด': ['All', 'すべて', '전체', '全部', 'Tất cả', 'Semua', 'Todo'],
  'ชิ้นส่วน': ['Parts', 'パーツ', '파트', '零件', 'Khối', 'Bagian', 'Piezas'],
  'เกมเพลย์': ['Gameplay', 'ゲームプレイ', '게임플레이', '玩法', 'Lối chơi', 'Gameplay', 'Jugabilidad'],
  'ฉาก': ['Scenery', '背景', '배경', '场景', 'Cảnh quan', 'Pemandangan', 'Escenario'],
  'ค้นหาโมเดล / พรีแฟบ...': ['Search models / prefabs...', 'モデル・プレハブを検索...', '모델 / 프리팹 검색...', '搜索模型 / 预制体...', 'Tìm mô hình / prefab...', 'Cari model / prefab...', 'Buscar modelos / prefabs...'],
  'บล็อกพื้นฐาน': ['Basic Block', '基本ブロック', '기본 블록', '基础方块', 'Khối cơ bản', 'Blok Dasar', 'Bloque básico'],
  'ชิ้นส่วนสี่เหลี่ยม 4x1x4': ['4x1x4 rectangular part', '4x1x4 長方形パーツ', '4x1x4 직사각형 파트', '4x1x4 矩形零件', 'Khối chữ nhật 4x1x4', 'Bagian kotak 4x1x4', 'Pieza rectangular 4x1x4'],
  'กำแพงกันตก': ['Guard Wall', '落下防止壁', '방어 벽', '护栏墙', 'Tường chắn', 'Dinding Pelindung', 'Muro protector'],
  'กำแพงสูงสำหรับกั้นฉาก': ['Tall barrier wall', 'ステージを区切る高い壁', '스테이지를 막는 높은 벽', '用于阻隔场景的高墙', 'Tường cao chắn cảnh', 'Dinding tinggi pembatas', 'Muro alto para delimitar'],
  'ทรงกลมตกแต่ง': ['Sphere', '球体', '구체', '球体', 'Hình cầu', 'Bola', 'Esfera'],
  'ลูกบอล PBR ผิวมัน': ['Glossy PBR sphere', '光沢PBRボール', '유광 PBR 구체', '光泽 PBR 球体', 'Quả cầu PBR bóng', 'Bola PBR mengilap', 'Esfera PBR brillante'],
  'เสากลม': ['Cylinder Pillar', '円柱', '원기둥', '圆柱', 'Trụ tròn', 'Pilar Silinder', 'Pilar cilíndrico'],
  'เสาตกแต่งทรงกระบอก': ['Decorative cylinder', '装飾用の円柱', '장식용 원기둥', '装饰性圆柱', 'Trụ tròn trang trí', 'Silinder dekoratif', 'Cilindro decorativo'],
  'ทางลาดขึ้น': ['Wedge Ramp', 'ウェッジ坂', '경사로', '斜坡', 'Dốc nghiêng', 'Tanjakan Wedge', 'Rampa cuña'],
  'ลิ่มเอียงเดินขึ้นได้': ['Walkable sloped wedge', '歩いて登れる傾斜パーツ', '걸어 올라갈 수 있는 경사로', '可行走的斜坡楔形块', 'Khối dốc đi lên được', 'Tanjakan yang bisa dilewati', 'Cuña inclinada transitable'],
  'มุมเข้าโค้ง (CornerWedge)': ['Corner Wedge', 'コーナーウェッジ', '코너 웨지', '角楔块', 'Nêm góc (CornerWedge)', 'Sudut Wedge', 'Cuña de esquina'],
  'ลิ่มเข้ามุมหลังคา 3 มิติสไตล์ Roblox': ['3D corner roof wedge', '3Dコーナー屋根パーツ', '3D 코너 지붕 웨지', '3D 屋顶角楔', 'Nêm góc mái 3D', 'Wedge sudut atap 3D', 'Cuña de esquina 3D'],
  'ทรงกรวย (Cone)': ['Cone', '円錐', '원뿔', '圆锥', 'Hình nón', 'Kerucut', 'Cono'],
  'กรวยแหลมสำหรับยอดปราสาท / เสา': ['Spire cone for towers / roofs', '塔や城の屋根用コーン', '성탑/기둥용 원뿔', '用于城堡尖顶的圆锥', 'Hình nón cho chóp tháp', 'Kerucut untuk menara', 'Cono para torres'],
  'วงแหวน (Torus Ring)': ['Torus Ring', 'トーラスリング', '토러스 링', '圆环', 'Vòng xuyến (Torus)', 'Cincin Torus', 'Anillo toro'],
  'วงแหวนเช็กพอยต์ / ห่วงลอยฟ้า': ['Checkpoint ring / hoop', 'チェックポイントリング', '체크포인트 링', '检查点圆环', 'Vòng checkpoint', 'Cincin checkpoint', 'Anillo de control'],
  'ซุ้มโค้งเดินลอด (Arch)': ['Walk-through Arch', 'アーチゲート', '아치형 문', '拱门', 'Vòm đi qua (Arch)', 'Lengkungan Arch', 'Arco transitable'],
  'ซุ้มประตูโค้งเดินลอดผ่านตรงกลางได้จริง': ['Archway you can walk through', '中央を通り抜けられるアーチ', '중앙을 통과할 수 있는 아치', '可从中间穿过的拱门', 'Cổng vòm đi xuyên qua được', 'Gerbang lengkung yang bisa dilewati', 'Arco por el que se puede pasar'],
  'บันไดทึบชิ้นเดียว (Solid Stairs)': ['Solid Stairs', '階段ブロック', '계단 블록', '实体楼梯', 'Cầu thang đặc', 'Tangga Solid', 'Escaleras sólidas'],
  'บล็อกบันได 4 ขั้นสำเร็จรูปเดินขึ้นลงลื่นไหล': ['4-step smooth solid stairs', 'スムーズに上り下りできる4段階段', '부드럽게 오르내리는 4단 계단', '4 级顺滑实体楼梯', 'Cầu thang 4 bậc liền khối', 'Tangga 4 langkah halus', 'Escaleras sólidas de 4 peldaños'],
  'บันได 4 ขั้น': ['4-Step Platform Set', '4段プラットフォーム', '4단 플랫폼 세트', '4 级台阶组', 'Bộ bậc 4 cấp', 'Set 4 Langkah', 'Escalera de 4 niveles'],
  'บันไดโครงปีน (Climb Truss)': ['Climb Truss', 'クライムトラス（はしご）', '클라임 트러스(사다리)', '攀爬桁架（梯子）', 'Thang khung leo (Truss)', 'Truss Panjat', 'Escalera de celosía (Truss)'],
  'โครงเหล็กปีนได้รอบทั้ง 4 ด้านสไตล์ Roblox': ['Steel lattice ladder climbable on all 4 sides', '4面どこからでも登れる金属トラス', '4면 모두 오를 수 있는 철제 트러스', '四面均可攀爬的金属桁架梯', 'Khung thép leo được cả 4 mặt', 'Rangka besi yang bisa dipanjat di semua 4 sisi', 'Celosía metálica escalable por los 4 lados'],
  'ชุดแท่นไล่ระดับแบบ Instancing': ['Instanced stepped platforms', 'インスタンシング段差セット', '인스턴싱 계단 세트', '实例化阶梯平台', 'Bộ bục bậc thang Instancing', 'Platform bertingkat Instancing', 'Plataformas escalonadas instanciadas'],
  'จุดเกิดผู้เล่น': ['Spawn Point', 'スポーン地点', '스폰 지점', '出生点', 'Điểm xuất hiện', 'Titik Muncul', 'Punto de aparición'],
  'SpawnLocation พร้อมทิศหันหน้า': ['Player spawn with facing direction', '向き付きスポーン位置', '방향 포함 스폰 위치', '带朝向的出生位置', 'SpawnLocation có hướng nhìn', 'SpawnLocation dengan arah hadap', 'SpawnLocation con orientación'],
  'แท่นดีดตัว (JumpPad)': ['Jump Pad', 'ジャンプ台', '점프 패드', '弹跳台', 'Bệ bật nhảy (JumpPad)', 'Bantalan Lompat', 'Plataforma de salto'],
  'ผูกแท็ก boost_pad อัตโนมัติ': ['Auto-tagged boost_pad', 'boost_padタグ自動付与', 'boost_pad 태그 자동 연결', '自动绑定 boost_pad 标签', 'Tự gắn thẻ boost_pad', 'Tag otomatis boost_pad', 'Etiqueta automática boost_pad'],
  'เหรียญทอง': ['Gold Coin', '金貨', '금화', '金币', 'Xu vàng', 'Koin Emas', 'Moneda de oro'],
  'เก็บได้เข้าช่องเก็บของอัตโนมัติ': ['Collectible item added to inventory', '自動でインベントリに入る収集アイテム', '인벤토리에 자동 추가되는 아이템', '自动收入背包的可收集物', 'Vật phẩm tự thêm vào túi đồ', 'Item koleksi masuk inventaris', 'Coleccionable añadido al inventario'],
  'คริสตัลชัยชนะ': ['Victory Crystal', '勝利クリスタル', '승리 크리스탈', '胜利水晶', 'Pha lê chiến thắng', 'Kristal Kemenangan', 'Cristal de victoria'],
  'แท็ก goal สำหรับฉากจบ': ['Tagged goal for finish lines', 'ゴール用goalタグ付き', '결승선용 goal 태그', '终点 goal 标签', 'Gắn thẻ goal cho đích đến', 'Tag goal untuk garis akhir', 'Etiqueta goal para meta'],
  'ต้นสนตกแต่ง': ['Pine Tree', 'モミの木', '소나무', '松树', 'Cây thông', 'Pohon Pinus', 'Pino'],
  'ต้นไม้ 3 ชั้นน้ำหนักเบา': ['Lightweight 3-tier tree', '軽量3段ツリー', '가벼운 3단 나무', '轻量三层松树', 'Cây 3 tầng nhẹ', 'Pohon 3 tingkat ringan', 'Árbol ligero de 3 niveles'],
  'โคมไฟสว่าง': ['Lantern Light', 'ランタンライト', '랜턴 조명', '灯笼光源', 'Đèn lồng sáng', 'Lampu Lentera', 'Lámpara'],
  'PointLight พร้อมโคม': ['PointLight with housing', 'シェード付きPointLight', '조명 포함 PointLight', '带灯罩的点光源', 'Đèn PointLight kèm chụp', 'PointLight dengan kap', 'PointLight con lámpara'],

  // StudioAIPanel
  'อัตโนมัติ (Auto-Detect)': ['Auto-Detect', '自動検出', '자동 감지', '自动检测', 'Tự nhận diện', 'Deteksi Otomatis', 'Detección automática'],
  'ล้างประวัติแชต': ['Clear chat history', 'チャット履歴を消去', '채팅 기록 지우기', '清空聊天记录', 'Xóa lịch sử trò chuyện', 'Hapus riwayat chat', 'Borrar historial'],
  'ภาษาที่ต้องการคุยกับ AI': ['Preferred AI language', 'AIとの会話言語', 'AI 대화 언어', '与 AI 对话的语言', 'Ngôn ngữ trò chuyện AI', 'Bahasa AI', 'Idioma de la IA'],
  'โหมดสมอง AI': ['AI Reasoning Mode', 'AI思考モード', 'AI 모드', 'AI 模式', 'Chế độ AI', 'Mode AI', 'Modo de IA'],
  'โค้ด/ระบบลึก': ['Deep Code & Systems', '高度コード・設計', '심층 코드/시스템', '深度代码/系统', 'Mã & hệ thống sâu', 'Kode/Sistem Mendalam', 'Código y sistemas'],
  'ตอบรวดเร็ว': ['Fast Reply', '高速応答', '빠른 응답', '快速回复', 'Trả lời nhanh', 'Respon Cepat', 'Respuesta rápida'],
  'บริบทโปรเจกต์ที่เปิดอยู่': ['Current project context', '開いているプロジェクト情報', '열려 있는 프로젝트 컨텍스트', '当前项目上下文', 'Ngữ cảnh dự án hiện tại', 'Konteks proyek aktif', 'Contexto del proyecto actual'],
  'คุณ': ['You', 'あなた', '나', '你', 'Bạn', 'Kamu', 'Tú'],
  'คัดลอกโค้ดแล้ว': ['Code copied', 'コードをコピーしました', '코드 복사됨', '已复制代码', 'Đã sao chép mã', 'Kode disalin', 'Código copiado'],
  'นำไปใช้แล้ว (ใช้ซ้ำ)': ['Applied (Re-apply)', '適用済み (再適用)', '적용됨 (재적용)', '已应用（重新应用）', 'Đã áp dụng (dùng lại)', 'Diterapkan (ulang)', 'Aplicado (reaplicar)'],
  'นำไปใช้ในโปรเจกต์': ['Apply to project', 'プロジェクトに適用', '프로젝트에 적용', '应用到项目', 'Áp dụng vào dự án', 'Terapkan ke proyek', 'Aplicar al proyecto'],
  'ส่งคำสั่ง': ['Send prompt', '送信', '전송', '发送', 'Gửi', 'Kirim', 'Enviar'],
  'กด Enter เพื่อส่ง • Shift+Enter เพื่อขึ้นบรรทัดใหม่': ['Press Enter to send • Shift+Enter for new line', 'Enterで送信 • Shift+Enterで改行', 'Enter로 전송 • Shift+Enter로 줄바꿈', '按 Enter 发送 • Shift+Enter 换行', 'Nhấn Enter để gửi • Shift+Enter xuống dòng', 'Tekan Enter untuk kirim • Shift+Enter baris baru', 'Pulsa Enter para enviar • Shift+Enter nueva línea'],
  'รองรับ KoraScript / JS, Scene 3D, Eclipse Animation, Logic Nodes และระบบโลก': ['Supports KoraScript / JS, 3D Scenes, Eclipse Animation, Logic Nodes & World Systems', 'KoraScript / JS、3Dシーン、アニメーション、ロジックノード、ワールド設定に対応', 'KoraScript / JS, 3D 씬, 애니메이션, 로직 노드 및 월드 시스템 지원', '支持 KoraScript / JS、3D 场景、动画、逻辑节点与世界系统', 'Hỗ trợ KoraScript / JS, Cảnh 3D, Hoạt ảnh, Logic Nodes & Hệ thống thế giới', 'Mendukung KoraScript / JS, Adegan 3D, Animasi, Logic Nodes & Sistem Dunia', 'Compatible con KoraScript / JS, escenas 3D, animaciones, nodos lógicos y sistemas'],
  'AI กำลังคิด วิเคราะห์โค้ด และออกแบบโครงสร้างโปรเจกต์ให้คุณ...': ['AI is analyzing code and designing your project...', 'AIがコードを分析してプロジェクトを設計しています...', 'AI가 코드를 분석하고 프로젝트를 설계하는 중...', 'AI 正在分析代码并设计项目结构...', 'AI đang phân tích mã và thiết kế dự án...', 'AI sedang menganalisis kode dan merancang proyek...', 'La IA está analizando el código y diseñando tu proyecto...'],
  'พิมพ์คำสั่งให้ AI ได้ทุกภาษา เช่น สร้างแมพปราสาท, เขียนโค้ดระบบร้านค้า/กระโดดสูง, สร้างอนิเมชั่นฟันดาบ, หรือวางโค้ดให้ช่วยแก้บั๊ก...': ['Ask the AI in any language: build maps, write scripts, create animations, or fix bugs...', 'どの言語でもOK: マップ生成、スクリプト作成、アニメーション、バグ修正を依頼...', '어떤 언어로든 요청하세요: 맵 제작, 스크립트 작성, 애니메이션, 버그 수정...', '可用任意语言向 AI 提问：创建地图、编写脚本、制作动画或修复 Bug...', 'Nhập yêu cầu bằng mọi ngôn ngữ: tạo bản đồ, viết code, tạo hoạt ảnh, sửa lỗi...', 'Tanyakan ke AI dalam bahasa apa saja: buat peta, skrip, animasi, atau perbaiki bug...', 'Pide a la IA en cualquier idioma: crear mapas, scripts, animaciones o corregir errores...'],

  // SaveCloudModal
  'จัดการโปรเจกต์และการจัดเก็บ': ['Project & Storage Manager', 'プロジェクトと保存管理', '프로젝트 및 저장 관리', '项目与存储管理', 'Quản lý dự án & lưu trữ', 'Manajer Proyek & Penyimpanan', 'Gestor de proyectos y almacenamiento'],
  'บันทึกในเครื่อง · ไฟล์ฟอร์แมตกลาง (TeraBox/คลาวด์อื่น) · Google Drive': ['Local Storage · Portable File (TeraBox/Cloud) · Google Drive', 'ローカル保存・汎用ファイル・Google Drive', '로컬 저장 · 공용 파일 · Google Drive', '本地存储 · 通用文件 · Google Drive', 'Lưu trên máy · Tệp trung gian · Google Drive', 'Lokal · File Portabel · Google Drive', 'Local · Archivo portátil · Google Drive'],
  'ชื่อโปรเจกต์:': ['Project name:', 'プロジェクト名:', '프로젝트 이름:', '项目名称:', 'Tên dự án:', 'Nama proyek:', 'Nombre del proyecto:'],
  'ล็อกโดยผู้สร้าง': ['Locked by creator', '制作者によりロック', '제작자가 잠금', '作者已锁定', 'Đã khóa bởi tác giả', 'Dikunci pembuat', 'Bloqueado por el creador'],
  'บนเครื่อง (IndexedDB)': ['Local (IndexedDB)', 'ローカル (IndexedDB)', '로컬 (IndexedDB)', '本地 (IndexedDB)', 'Trên máy (IndexedDB)', 'Lokal (IndexedDB)', 'Local (IndexedDB)'],
  'ไฟล์กลาง (TeraBox / อื่นๆ)': ['Portable File (TeraBox / Other)', '汎用ファイル (TeraBox 等)', '공용 파일 (TeraBox / 기타)', '通用文件（TeraBox 等）', 'Tệp trung gian (TeraBox / Khác)', 'File Portabel (TeraBox / Lain)', 'Archivo portátil (TeraBox / Otros)'],
  'สร้างเกมใหม่ (ฐานว่าง)': ['New Blank Game', '新規ゲーム（空白ベース）', '새 빈 게임 만들기', '新建空白游戏', 'Tạo game mới (trống)', 'Game Baru Kosong', 'Nuevo juego vacío'],
  'โปรเจกต์ที่บันทึกไว้ในเบราว์เซอร์นี้': ['Projects saved in this browser', 'このブラウザに保存されたプロジェクト', '이 브라우저에 저장된 프로젝트', '保存在此浏览器中的项目', 'Dự án đã lưu trong trình duyệt này', 'Proyek tersimpan di browser ini', 'Proyectos guardados en este navegador'],
  'เกมของคุณ': ['Your Game', '自分のゲーム', '내 게임', '你的游戏', 'Game của bạn', 'Game Anda', 'Tu juego'],
  'ผู้สร้างอื่น': ['Other Creator', '他の制作者', '다른 제작자', '其他作者', 'Tác giả khác', 'Pembuat lain', 'Otro creador'],
  'เปิดแก้ไข': ['Edit', '編集', '편집', '编辑', 'Chỉnh sửa', 'Edit', 'Editar'],
  'เข้าเล่น': ['Play', 'プレイ', '플레이', '游玩', 'Chơi', 'Main', 'Jugar'],
  'ลบ': ['Delete', '削除', '삭제', '删除', 'Xóa', 'Hapus', 'Eliminar'],
  'ล็อกการส่งออก': ['Export Locked', 'エクスポート制限', '내보내기 잠김', '导出已锁定', 'Đã khóa xuất tệp', 'Ekspor Dikunci', 'Exportación bloqueada'],
  'ไฟล์เกมขนาดเต็ม (.kblox.json)': ['Full Game File (.kblox.json)', 'フルファイル (.kblox.json)', '전체 파일 (.kblox.json)', '完整文件 (.kblox.json)', 'Tệp đầy đủ (.kblox.json)', 'File Penuh (.kblox.json)', 'Archivo completo (.kblox.json)'],
  'ย่อขนาด (.min.json)': ['Minified (.min.json)', '軽量版 (.min.json)', '압축본 (.min.json)', '精简版 (.min.json)', 'Thu gọn (.min.json)', 'Ringkas (.min.json)', 'Minificado (.min.json)'],
  'บีบอัดสูงสุด (.gz)': ['Max Compressed (.gz)', '最大圧縮 (.gz)', '최대 압축 (.gz)', '极限压缩 (.gz)', 'Nén tối đa (.gz)', 'Kompresi Maks (.gz)', 'Máxima compresión (.gz)'],
  'ส่งออกไฟล์ขนาดเล็กที่สุด (ระบบครบ 100%)': ['Export smallest file (100% features)', '最小サイズで書き出し（全機能保持）', '최소 용량 내보내기 (100% 기능)', '导出最小文件（保留 100% 功能）', 'Xuất tệp nhỏ nhất (đủ 100%)', 'Ekspor terkecil (100% fitur)', 'Exportar más pequeño (100% funciones)'],
  'นำเข้าไฟล์โปรเจกต์เกม': ['Import Game Project', 'プロジェクトを読み込み', '프로젝트 가져오기', '导入游戏项目', 'Nhập dự án game', 'Impor Proyek Game', 'Importar proyecto'],
  'นำเข้าไฟล์โปรเจกต์': ['Import Project File', 'ファイルを選択', '파일 가져오기', '导入项目文件', 'Nhập tệp dự án', 'Impor File Proyek', 'Importar archivo'],
  'เชื่อมต่อบัญชี Google Drive ของคุณเอง': ['Connect your Google Drive account', 'Google Driveに接続', 'Google Drive 계정 연결', '连接你的 Google Drive 账号', 'Kết nối tài khoản Google Drive', 'Hubungkan akun Google Drive', 'Conecta tu cuenta de Google Drive'],
  'กำลังเชื่อมต่อ...': ['Connecting...', '接続中...', '연결 중...', '正在连接...', 'Đang kết nối...', 'Menghubungkan...', 'Conectando...'],
  'รีเฟรชรายการ': ['Refresh list', '一覧を更新', '목록 새로고침', '刷新列表', 'Làm mới', 'Muat ulang', 'Actualizar lista'],
  'ออกจากระบบ Google Drive': ['Sign out of Google Drive', 'Google Driveからログアウト', 'Google Drive 로그아웃', '退出 Google Drive', 'Đăng xuất Google Drive', 'Keluar Google Drive', 'Cerrar sesión de Google Drive'],
  'กำลังโหลดรายการไฟล์...': ['Loading file list...', 'ファイル一覧を読み込み中...', '파일 목록 불러오는 중...', '正在加载文件列表...', 'Đang tải danh sách tệp...', 'Memuat daftar file...', 'Cargando lista de archivos...'],
  'ยืนยันการเขียนทับไฟล์บน Google Drive': ['Confirm Overwrite on Google Drive', 'Google Driveの上書き確認', 'Google Drive 덮어쓰기 확인', '确认覆盖 Google Drive 文件', 'Xác nhận ghi đè trên Google Drive', 'Konfirmasi Timpa Google Drive', 'Confirmar sobrescritura en Google Drive'],
  'ยืนยันเขียนทับ': ['Overwrite', '上書き', '덮어쓰기', '覆盖', 'Ghi đè', 'Timpa', 'Sobrescribir'],
  'ยืนยันการลบไฟล์บน Google Drive': ['Confirm Delete on Google Drive', 'Google Driveの削除確認', 'Google Drive 삭제 확인', '确认删除 Google Drive 文件', 'Xác nhận xóa trên Google Drive', 'Konfirmasi Hapus Google Drive', 'Confirmar eliminación en Google Drive'],
  'ยืนยันลบไฟล์': ['Delete File', 'ファイルを削除', '파일 삭제', '删除文件', 'Xóa tệp', 'Hapus File', 'Eliminar archivo'],

  // App.tsx toasts, placeholders & common studio messages
  'ทดลองเล่น': ['Play Test', 'テストプレイ', '플레이 테스트', '试玩', 'Chơi thử', 'Uji Main', 'Probar'],
  'กรุณาสมัครสมาชิกหรือเข้าสู่ระบบก่อนสร้างและแก้ไขเกม': ['Please sign up or sign in before creating or editing games.', 'ゲームを作成・編集するにはログインしてください。', '게임을 만들고 편집하려면 로그인해 주세요.', '创建或编辑游戏前请先注册或登录。', 'Vui lòng đăng ký hoặc đăng nhập trước khi tạo và chỉnh sửa game.', 'Silakan daftar atau masuk sebelum membuat/mengedit game.', 'Regístrate o inicia sesión antes de crear o editar juegos.'],
  'ไม่มีสิทธิ์แก้ไขเกมที่ไม่ใช่ของคุณ': ['You do not have permission to edit someone else’s game.', '他のユーザーのゲームを編集する権限がありません。', '다른 사람의 게임을 편집할 권한이 없습니다.', '无权编辑他人的游戏。', 'Bạn không có quyền sửa game của người khác.', 'Anda tidak memiliki izin mengedit game orang lain.', 'No tienes permiso para editar el juego de otra persona.'],
  'ช่องเก็บของเต็มแล้ว': ['Inventory is full', 'インベントリがいっぱいです', '인벤토리가 가득 찼습니다', '背包已满', 'Túi đồ đã đầy', 'Inventaris penuh', 'El inventario está lleno'],
  'พลังชีวิตหมด! เกิดใหม่ที่จุดเริ่มต้น': ['Out of HP! Respawned at spawn point.', 'HPが0になりました！スポーン地点に戻ります。', '체력이 소진되었습니다! 시작 지점에서 부활합니다.', '生命值耗尽！已在出生点重生。', 'Hết máu! Hồi sinh tại điểm xuất phát.', 'HP habis! Hidup kembali di titik awal.', '¡Sin salud! Reapareciste en el inicio.'],
  'ตกจากที่สูง! เกิดใหม่ที่จุดเริ่มต้น': ['Fell out of bounds! Respawned at spawn point.', '落下しました！スポーン地点に戻ります。', '추락했습니다! 시작 지점에서 부활합니다.', '掉落出界！已在出生点重生。', 'Rơi xuống vực! Hồi sinh tại điểm xuất phát.', 'Terjatuh! Hidup kembali di titik awal.', '¡Caíste al vacío! Reapareciste en el inicio.'],
  'อัปเดตชุดตัวละครเรียบร้อย!': ['Avatar outfit updated!', 'アバター衣装を更新しました！', '아바타 의상이 업데이트되었습니다!', '角色装扮已更新！', 'Đã cập nhật trang phục nhân vật!', 'Kostum avatar diperbarui!', '¡Atuendo actualizado!'],
  'ไม่สามารถแก้ไขหรือคัดลอกเกมที่ไม่ใช่ของคุณได้': ['Cannot edit or copy a game you do not own.', '所有していないゲームは編集・コピーできません。', '소유하지 않은 게임은 편집하거나 복사할 수 없습니다.', '无法编辑或复制非本人拥有的游戏。', 'Không thể sửa hoặc sao chép game không phải của bạn.', 'Tidak dapat mengedit atau menyalin game milik orang lain.', 'No se puede editar ni copiar un juego que no es tuyo.'],
  'ไม่พบข้อมูลโปรเจกต์ในเครื่อง หรือไฟล์เสียหาย': ['Project not found locally or file is corrupted.', 'プロジェクトが見つからないか、ファイルが破損しています。', '로컬 프로젝트를 찾을 수 없거나 파일이 손상되었습니다.', '本地未找到项目或文件已损坏。', 'Không tìm thấy dự án trên máy hoặc tệp bị lỗi.', 'Proyek tidak ditemukan atau file rusak.', 'Proyecto no encontrado o archivo dañado.'],
  'ไม่พบเกมนี้บนเซิร์ฟเวอร์เว็บ': ['Game not found on the web server.', 'Webサーバーにゲームが見つかりません。', '웹 서버에서 게임을 찾을 수 없습니다.', '在网页服务器上未找到此游戏。', 'Không tìm thấy game này trên máy chủ web.', 'Game tidak ditemukan di server web.', 'Juego no encontrado en el servidor web.'],
  'ข้อมูลเกมบนเว็บไม่สมบูรณ์': ['Web game data is incomplete.', 'Webゲームのデータが不完全です。', '웹 게임 데이터가 불완전합니다.', '网页游戏数据不完整。', 'Dữ liệu game trên web không đầy đủ.', 'Data game web tidak lengkap.', 'Datos del juego web incompletos.'],
  'ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์เพื่อเปิดเกมได้': ['Cannot connect to server to load game.', 'サーバーに接続できません。', '서버에 연결할 수 없습니다.', '无法连接服务器加载游戏。', 'Không thể kết nối máy chủ để mở game.', 'Tidak dapat terhubung ke server.', 'No se puede conectar al servidor para abrir el juego.'],
  'อัปโหลดเกมขึ้นเว็บเรียบร้อย! คัดลอกลิงก์ไปให้เพื่อนเล่นได้เลย': ['Game published to web! Copy the link to share with friends.', 'Webに公開しました！リンクを友達と共有できます。', '웹에 게시되었습니다! 링크를 공유해 보세요.', '已发布到网页！复制链接即可分享给好友。', 'Đã xuất bản lên web! Sao chép liên kết để chia sẻ.', 'Game diterbitkan ke web! Bagikan tautannya.', '¡Juego publicado! Copia el enlace para compartirlo.'],
  'อัปโหลดขึ้นเว็บไม่สำเร็จ': ['Failed to publish to web.', 'Webへの公開に失敗しました。', '웹 게시 실패.', '发布到网页失败。', 'Xuất bản lên web thất bại.', 'Gagal menerbitkan ke web.', 'No se pudo publicar en la web.'],
  'กรุณาเลือกอย่างน้อย 2 พาร์ทเพื่อรวมโมเดล (Union / Intersect)': ['Select at least 2 parts for Union / Intersect.', 'Union / Intersect には2つ以上のパーツを選択してください。', 'Union / Intersect를 위해 최소 2개의 파트를 선택하세요.', '请至少选择 2 个零件以执行 Union / Intersect。', 'Vui lòng chọn ít nhất 2 khối để Union / Intersect.', 'Pilih minimal 2 bagian untuk Union / Intersect.', 'Selecciona al menos 2 piezas para Union / Intersect.'],
  'ไม่สามารถรวม CSG ได้ (ต้องมีพาร์ทหลักที่ไม่เป็น Negate อย่างน้อย 1 ชิ้น)': ['Cannot perform CSG (requires at least 1 non-Negate part).', 'CSG結合できません（Negate以外のパーツが1つ以上必要です）。', 'CSG 결합 불가 (Negate가 아닌 파트가 최소 1개 필요).', '无法执行 CSG（至少需要 1 个非 Negate 零件）。', 'Không thể gộp CSG (cần ít nhất 1 khối không phải Negate).', 'CSG gagal (butuh minimal 1 bagian non-Negate).', 'No se puede hacer CSG (requiere al menos 1 pieza no Negate).'],
  'ตรวจพบการแก้ไขไฟล์จากภายนอก — ล็อกโหมดแก้ไขเพื่อความปลอดภัย': ['External file modification detected — edit mode locked for safety.', '外部からのファイル変更を検出したため編集をロックしました。', '외부 파일 수정이 감지되어 편집 모드가 잠겼습니다.', '检测到外部修改文件 — 已锁定编辑模式以确保安全。', 'Phát hiện tệp bị sửa từ bên ngoài — đã khóa chỉnh sửa.', 'Modifikasi eksternal terdeteksi — mode edit dikunci.', 'Modificación externa detectada — edición bloqueada por seguridad.'],
  'กรุณาเข้าสู่ระบบก่อนแก้ไขเกม — เปิดโหมดเล่นให้แทน': ['Please sign in to edit — opened in Play Mode instead.', '編集するにはログインしてください（プレイモードで開きました）。', '편집하려면 로그인하세요 — 플레이 모드로 열었습니다.', '请登录后编辑 — 已改为游玩模式打开。', 'Vui lòng đăng nhập để sửa — đã mở chế độ chơi.', 'Masuk untuk mengedit — dibuka di Mode Main.', 'Inicia sesión para editar — abierto en modo juego.'],
  'AI อัปเดตการตั้งค่าแสง/ท้องฟ้า/ฟิสิกส์แล้ว': ['AI updated lighting / sky / physics settings.', 'AIがライト・空・物理設定を更新しました。', 'AI가 조명/하늘/물리 설정을 업데이트했습니다.', 'AI 已更新光照 / 天空 / 物理设置。', 'AI đã cập nhật ánh sáng / bầu trời / vật lý.', 'AI memperbarui pencahayaan / langit / fisika.', 'La IA actualizó iluminación / cielo / física.'],
  'เลือกชิ้นส่วน 3D หรือสร้างโมเดลในฉากก่อนส่งเข้าห้องแต่งตัว': ['Select a 3D part or model first before sending to Wardrobe.', '着せ替え室に送る前に3Dパーツを選択してください。', '의상실로 보내기 전에 3D 파트를 먼저 선택하세요.', '发送到衣橱前请先选择 3D 零件或模型。', 'Chọn một mô hình 3D trước khi gửi vào tủ đồ.', 'Pilih bagian 3D dulu sebelum dikirim ke Lemari.', 'Selecciona una pieza 3D antes de enviarla al vestuario.'],
  'เพิ่มบล็อกลงฉากแล้ว': ['Added a block to the scene', 'ブロックを追加しました', '블록을 추가했습니다', '已添加方块到场景', 'Đã thêm khối vào cảnh', 'Blok ditambahkan ke adegan', 'Bloque añadido a la escena'],
  'เพิ่มเหรียญลงฉากแล้ว': ['Added a coin to the scene', 'コインを追加しました', '코인을 추가했습니다', '已添加金币到场景', 'Đã thêm xu vào cảnh', 'Koin ditambahkan ke adegan', 'Moneda añadida a la escena'],
  'เพิ่มต้นไม้ลงฉากแล้ว': ['Added a tree to the scene', '木を追加しました', '나무를 추가했습니다', '已添加树木到场景', 'Đã thêm cây vào cảnh', 'Pohon ditambahkan ke adegan', 'Árbol añadido a la escena'],
  'เพิ่มแท่นดีดตัวลงฉากแล้ว': ['Added a jump pad to the scene', 'ジャンプ台を追加しました', '점프 패드를 추가했습니다', '已添加弹跳台到场景', 'Đã thêm bệ nhảy vào cảnh', 'Bantalan lompat ditambahkan', 'Plataforma de salto añadida'],
  'Command Bar (เช่น help, count, add block, add coin, add tree)': ['Command Bar (e.g. help, count, add block, add coin, add tree)', 'コマンドバー (例: help, count, add block, add coin, add tree)', '명령어 바 (예: help, count, add block, add coin, add tree)', '命令栏（例如 help, count, add block, add coin, add tree）', 'Thanh lệnh (VD: help, count, add block, add coin, add tree)', 'Command Bar (mis. help, count, add block, add coin, add tree)', 'Barra de comandos (p. ej. help, count, add block, add coin, add tree)'],
  'ยังไม่มีข้อความ Output กด "ทดลองเล่น" หรือพิมพ์ help ใน Command Bar': ['No output yet. Click "Play Test" or type help in the Command Bar.', '出力はまだありません。「テストプレイ」または Command Bar に help と入力してください。', '아직 출력이 없습니다. "플레이 테스트"를 누르거나 help를 입력하세요.', '暂无输出。点击“试玩”或在命令栏输入 help。', 'Chưa có đầu ra. Nhấn "Chơi thử" hoặc nhập help.', 'Belum ada output. Klik "Uji Main" atau ketik help.', 'Sin salida aún. Pulsa "Probar" o escribe help.'],
  'คำสั่ง: help · count · clear · focus · add block · add coin · add tree · add pad': ['Commands: help · count · clear · focus · add block · add coin · add tree · add pad', 'コマンド: help · count · clear · focus · add block · add coin · add tree · add pad', '명령어: help · count · clear · focus · add block · add coin · add tree · add pad', '命令：help · count · clear · focus · add block · add coin · add tree · add pad', 'Lệnh: help · count · clear · focus · add block · add coin · add tree · add pad', 'Perintah: help · count · clear · focus · add block · add coin · add tree · add pad', 'Comandos: help · count · clear · focus · add block · add coin · add tree · add pad'],

  // Studio sub-panels common terms (Systems, CodeEditor, NodeEditor, Animation, Clothing, Wardrobe)
  'ระบบฟิสิกส์': ['Physics System', '物理システム', '물리 시스템', '物理系统', 'Hệ thống vật lý', 'Sistem Fisika', 'Sistema de física'],
  'ระบบแชต': ['Chat System', 'チャットシステム', '채팅 시스템', '聊天系统', 'Hệ thống chat', 'Sistem Chat', 'Sistema de chat'],
  'ระบบเสียง': ['Audio System', 'サウンドシステム', '오디오 시스템', '音频系统', 'Hệ thống âm thanh', 'Sistem Audio', 'Sistema de audio'],
  'ระบบกล้องและผู้เล่น': ['Camera & Player', 'カメラ＆プレイヤー', '카메라 및 플레이어', '相机与玩家', 'Camera & người chơi', 'Kamera & Pemain', 'Cámara y jugador'],
  'ช่องเก็บของ': ['Inventory', 'インベントリ', '인벤토리', '背包', 'Túi đồ', 'Inventaris', 'Inventario'],
  'บันทึก': ['Save', '保存', '저장', '保存', 'Lưu', 'Simpan', 'Guardar'],
  'ยกเลิก': ['Cancel', 'キャンセル', '취소', '取消', 'Hủy', 'Batal', 'Cancelar'],
  'ยืนยัน': ['Confirm', '確認', '확인', '确认', 'Xác nhận', 'Konfirmasi', 'Confirmar'],
  'รีเซ็ต': ['Reset', 'リセット', '초기화', '重置', 'Đặt lại', 'Reset', 'Restablecer'],
  'คัดลอก': ['Copy', 'コピー', '복사', '复制', 'Sao chép', 'Salin', 'Copiar'],
  'เปิด': ['On', 'オン', '켜기', '开启', 'Bật', 'Aktif', 'Activado'],
  'ปิดใช้งาน': ['Disabled', '無効', '비활성화', '已禁用', 'Đã tắt', 'Nonaktif', 'Desactivado'],
  'กำลังบันทึก...': ['Saving...', '保存中...', '저장 중...', '保存中...', 'Đang lưu...', 'Menyimpan...', 'Guardando...'],
  'บันทึกแล้ว': ['Saved', '保存済み', '저장됨', '已保存', 'Đã lưu', 'Tersimpan', 'Guardado'],
  'สีหลัก': ['Primary Color', 'メインカラー', '기본 색상', '主色', 'Màu chính', 'Warna Utama', 'Color principal'],
  'สีผิว': ['Skin Tone', '肌の色', '피부색', '肤色', 'Màu da', 'Warna Kulit', 'Tono de piel'],

  // Animations Studio & 2D/3D Clothing
  'กลับสตูดิโอ': ['Back to Studio', 'スタジオに戻る', '스튜디오로 돌아가기', '返回工作室', 'Quay lại Studio', 'Kembali ke Studio', 'Volver al estudio'],
  'กลับล็อบบี้': ['Back to Lobby', 'ロビーに戻る', '로비로 돌아가기', '返回大厅', 'Quay lại sảnh', 'Kembali ke Lobi', 'Volver al lobby'],
  'ส่งเข้าสตูดิโอ': ['Export to Studio', 'スタジオへ書き出し', '스튜디오로 내보내기', '导出到工作室', 'Xuất sang Studio', 'Ekspor ke Studio', 'Exportar al estudio'],
  'นำเข้า Anim': ['Import Anim', 'アニメ読込', '애니메이션 가져오기', '导入动画', 'Nhập Anim', 'Impor Anim', 'Importar Anim'],
  'โครงกระดูก (Outliner)': ['Outliner / Bones', 'アウトライナー / ボーン', '아웃라이너 / 본', '大纲 / 骨骼', 'Cấu trúc xương (Outliner)', 'Outliner / Tulang', 'Outliner / Huesos'],
  'ท่าเริ่มต้น ▾': ['Presets ▾', 'プリセット ▾', '프리셋 ▾', '预设动作 ▾', 'Mẫu sẵn ▾', 'Preset ▾', 'Ajustes ▾'],
  '1. ชุด 2D (ค่าเริ่มต้น)': ['1. 2D Outfit (Default)', '1. 2D衣装（デフォルト）', '1. 2D 의상 (기본)', '1. 2D 服装（默认）', '1. Trang phục 2D (Mặc định)', '1. Kostum 2D (Default)', '1. Ropa 2D (Predeterminado)'],
  '2. ชุด 3D (ตัวเลือกเสริม)': ['2. 3D Outfit (Optional)', '2. 3D衣装（オプション）', '2. 3D 의상 (선택 사항)', '2. 3D 服装（可选）', '2. Trang phục 3D (Tùy chọn)', '2. Kostum 3D (Opsional)', '2. Ropa 3D (Opcional)'],
  '3. เครื่องประดับ 3D (ตัวเลือกเสริม)': ['3. 3D Accessories (Optional)', '3. 3Dアクセサリー（任意）', '3. 3D 액세서리 (선택)', '3. 3D 配饰（可选）', '3. Phụ kiện 3D (Tùy chọn)', '3. Aksesori 3D (Opsional)', '3. Accesorios 3D (Opcional)'],
  'ปิดชุด 3D (กลับเป็นชุด 2D ล้วน)': ['Disable 3D (Use 2D Only)', '3Dをオフ（2Dのみ）', '3D 끄기 (2D 전용)', '关闭 3D（仅用 2D）', 'Tắt 3D (Chỉ dùng 2D)', 'Matikan 3D (Hanya 2D)', 'Desactivar 3D (Solo 2D)'],
  'ชุด 3D เป็นตัวเลือกเสริมเท่านั้น — ค่าเริ่มต้นของตัวละครจะใช้ชุด 2D แบบคลาสสิก': ['3D outfits are optional — the default character uses classic 2D clothing.', '3D衣装はオプションです。初期状態はクラシック2D衣装です。', '3D 의상은 선택 사항이며 기본 캐릭터는 클래식 2D 의상을 사용합니다.', '3D 服装为可选项，默认角色使用经典 2D 服装。', 'Trang phục 3D chỉ là tùy chọn — nhân vật mặc định dùng đồ 2D cổ điển.', 'Kostum 3D bersifat opsional — karakter default memakai baju 2D klasik.', 'La ropa 3D es opcional; el personaje usa ropa 2D clásica por defecto.'],
  'สีเสื้อ': ['Shirt Color', 'シャツの色', '셔츠 색상', '上衣颜色', 'Màu áo', 'Warna Baju', 'Color de camisa'],
  'สีกางเกง': ['Pants Color', 'パンツの色', '바지 색상', '裤子颜色', 'Màu quần', 'Warna Celana', 'Color de pantalón'],
  'ผม': ['Hair', '髪', '머리', '头发', 'Tóc', 'Rambut', 'Pelo'],
  'หมวก': ['Hat', '帽子', '모자', '帽子', 'Mũ', 'Topi', 'Sombrero'],
  'เสื้อ': ['Shirt', 'シャツ', '셔츠', '上衣', 'Áo', 'Baju', 'Camisa'],
  'กางเกง': ['Pants', 'パンツ', '바지', '裤子', 'Quần', 'Celana', 'Pantalón'],
  'เครื่องประดับ': ['Accessories', 'アクセサリー', '액세서리', '配饰', 'Phụ kiện', 'Aksesori', 'Accesorios'],
  'ใบหน้า': ['Face', '顔', '얼굴', '脸部', 'Khuôn mặt', 'Wajah', 'Rostro'],
  'ชุดตัวละคร': ['Avatar Outfit', 'アバター衣装', '아바타 의상', '角色装扮', 'Trang phục', 'Kostum Avatar', 'Atuendo'],
  'ห้องแต่งตัว': ['Wardrobe', '着せ替え室', '의상실', '衣橱', 'Tủ đồ', 'Lemari Pakaian', 'Vestuario'],
  'สวมใส่': ['Equip', '装備', '착용', '穿戴', 'Trang bị', 'Pakai', 'Equipar'],
  'สวมใส่อยู่': ['Equipped', '装備中', '착용 중', '已穿戴', 'Đang mặc', 'Dipakai', 'Equipado'],
  'ถอด': ['Unequip', '外す', '해제', '卸下', 'Tháo', 'Lepas', 'Quitar'],
  'เพิ่มสคริปต์': ['New Script', '新規スクリプト', '새 스크립트', '新建脚本', 'Thêm script', 'Skrip Baru', 'Nuevo script'],
  'รันทดสอบ': ['Run Test', 'テスト実行', '테스트 실행', '运行测试', 'Chạy thử', 'Jalankan Uji', 'Ejecutar prueba'],
  'ค้นหา': ['Search', '検索', '검색', '搜索', 'Tìm kiếm', 'Cari', 'Buscar'],
  'เพิ่มคีย์เฟรม': ['Add Keyframe', 'キーフレーム追加', '키프레임 추가', '添加关键帧', 'Thêm keyframe', 'Tambah Keyframe', 'Añadir fotograma'],
  'เล่น': ['Play', '再生', '재생', '播放', 'Phát', 'Putar', 'Reproducir'],
  'หยุด': ['Stop', '停止', '정지', '停止', 'Dừng', 'Berhenti', 'Detener'],
  'วนซ้ำ': ['Loop', 'ループ', '반복', '循环', 'Lặp lại', 'Ulang', 'Bucle'],
  'ความเร็ว': ['Speed', '速度', '속도', '速度', 'Tốc độ', 'Kecepatan', 'Velocidad'],
  'ความสูงกระโดด': ['Jump Force', 'ジャンプ力', '점프력', '跳跃力', 'Lực nhảy', 'Kekuatan Lompat', 'Fuerza de salto'],
  'แรงโน้มถ่วง': ['Gravity', '重力', '중력', '重力', 'Trọng lực', 'Gravitasi', 'Gravedad'],
  'ความเร็วเดิน': ['Walk Speed', '歩行速度', '걷기 속도', '行走速度', 'Tốc độ đi', 'Kecepatan Jalan', 'Velocidad al caminar'],
  'ความเร็ววิ่ง': ['Run Speed', '走行速度', '달리기 속도', '奔跑速度', 'Tốc độ chạy', 'Kecepatan Lari', 'Velocidad al correr'],
  'เพิ่มโหนด': ['Add Node', 'ノード追加', '노드 추가', '添加节点', 'Thêm node', 'Tambah Node', 'Añadir nodo'],
  'เชื่อมสาย': ['Connect', '接続', '연결', '连接', 'Nối dây', 'Hubungkan', 'Conectar'],
};

interface DynamicPattern {
  regex: RegExp;
  format: (m: RegExpMatchArray, lang: NonThaiLang) => string;
}

const DYNAMIC_UI_PATTERNS: DynamicPattern[] = [
  {
    regex: /^(\d+(?:\.\d+)?)\s*ม\.$/,
    format: (m, l) => (l === 'zh' ? `${m[1]} 米` : `${m[1]} m`),
  },
  {
    regex: /^ดาวน์โหลด\s+"([^"]+)"\s+(?:เรียบร้อยแล้ว|แล้ว)$/,
    format: (m, l) => {
      const f = m[1];
      return {
        en: `Downloaded "${f}"`,
        ja: `"${f}" をダウンロードしました`,
        ko: `"${f}" 다운로드 완료`,
        zh: `已下载 "${f}"`,
        vi: `Đã tải "${f}"`,
        id: `"${f}" berhasil diunduh`,
        es: `"${f}" descargado`,
      }[l];
    },
  },
  {
    regex: /^ลบวัตถุ\s+(\d+)\s+ชิ้นแล้ว$/,
    format: (m, l) => {
      const n = m[1];
      return {
        en: `Deleted ${n} objects`,
        ja: `${n} 個のオブジェクトを削除しました`,
        ko: `오브젝트 ${n}개 삭제됨`,
        zh: `已删除 ${n} 个对象`,
        vi: `Đã xóa ${n} đối tượng`,
        id: `${n} objek dihapus`,
        es: `${n} objetos eliminados`,
      }[l];
    },
  },
  {
    regex: /^ทำสำเนา\s+(\d+)\s+ชิ้นแล้ว$/,
    format: (m, l) => {
      const n = m[1];
      return {
        en: `Duplicated ${n} objects`,
        ja: `${n} 個のオブジェクトを複製しました`,
        ko: `오브젝트 ${n}개 복제됨`,
        zh: `已复制 ${n} 个对象`,
        vi: `Đã nhân bản ${n} đối tượng`,
        id: `${n} objek digandakan`,
        es: `${n} objetos duplicados`,
      }[l];
    },
  },
  {
    regex: /^วาง\s+"([^"]+)"\s+ลงฉากแล้ว\s*\((\d+)\s*ชิ้น\)$/,
    format: (m, l) => {
      const [, name, n] = m;
      return {
        en: `Placed "${name}" into scene (${n})`,
        ja: `"${name}" をシーンに配置しました (${n})`,
        ko: `"${name}" 씬에 배치됨 (${n}개)`,
        zh: `已将 "${name}" 放入场景 (${n} 个)`,
        vi: `Đã đặt "${name}" vào cảnh (${n})`,
        id: `"${name}" ditempatkan ke adegan (${n})`,
        es: `"${name}" colocado en la escena (${n})`,
      }[l];
    },
  },
  {
    regex: /^สร้างเกมใหม่\s+"([^"]+)"\s+แล้ว$/,
    format: (m, l) => {
      const name = m[1];
      return {
        en: `Created new game "${name}"`,
        ja: `新しいゲーム "${name}" を作成しました`,
        ko: `새 게임 "${name}" 생성됨`,
        zh: `已创建新游戏 "${name}"`,
        vi: `Đã tạo game mới "${name}"`,
        id: `Game baru "${name}" dibuat`,
        es: `Juego nuevo "${name}" creado`,
      }[l];
    },
  },
  {
    regex: /^ใส่ชุด\s+"([^"]+)"\s+แล้ว$/,
    format: (m, l) => {
      const name = m[1];
      return {
        en: `Equipped "${name}"`,
        ja: `"${name}" を装備しました`,
        ko: `"${name}" 착용 완료`,
        zh: `已穿戴 "${name}"`,
        vi: `Đã mặc "${name}"`,
        id: `"${name}" dipakai`,
        es: `"${name}" equipado`,
      }[l];
    },
  },
  {
    regex: /^บันทึก\s+"([^"]+)"\s+เข้าคลังชุด 3D แล้ว$/,
    format: (m, l) => {
      const name = m[1];
      return {
        en: `Saved "${name}" to 3D Wardrobe`,
        ja: `"${name}" を3Dワードローブに保存しました`,
        ko: `"${name}" 3D 의상실에 저장됨`,
        zh: `已将 "${name}" 保存至 3D 衣橱`,
        vi: `Đã lưu "${name}" vào tủ đồ 3D`,
        id: `"${name}" disimpan ke Lemari 3D`,
        es: `"${name}" guardado en el vestuario 3D`,
      }[l];
    },
  },
  {
    regex: /^ผู้สร้างจำกัดผู้เล่นสูงสุด\s+(\d+)\s+คนต่อเซิร์ฟเวอร์$/,
    format: (m, l) => {
      const n = m[1];
      return {
        en: `Creator limited this server to ${n} players max`,
        ja: `このサーバーは最大 ${n} 人までに制限されています`,
        ko: `제작자가 서버 최대 인원을 ${n}명으로 제한했습니다`,
        zh: `作者限制此服务器最多 ${n} 名玩家`,
        vi: `Tác giả giới hạn tối đa ${n} người chơi mỗi máy chủ`,
        id: `Pembuat membatasi maksimal ${n} pemain per server`,
        es: `El creador limitó este servidor a ${n} jugadores máximo`,
      }[l];
    },
  },
  {
    regex: /^AI เพิ่มวัตถุ 3D ลงในฉากแล้ว\s+(\d+)\s+ชิ้น$/,
    format: (m, l) => {
      const n = m[1];
      return {
        en: `AI added ${n} 3D objects to the scene`,
        ja: `AIが3Dオブジェクトを ${n} 個追加しました`,
        ko: `AI가 3D 오브젝트 ${n}개를 추가했습니다`,
        zh: `AI 已向场景添加 ${n} 个 3D 对象`,
        vi: `AI đã thêm ${n} đối tượng 3D vào cảnh`,
        id: `AI menambahkan ${n} objek 3D ke adegan`,
        es: `La IA añadió ${n} objetos 3D a la escena`,
      }[l];
    },
  },
  {
    regex: /^AI บันทึกสคริปต์\s+"([^"]+)"\s+แล้ว$/,
    format: (m, l) => {
      const name = m[1];
      return {
        en: `AI saved script "${name}"`,
        ja: `AIがスクリプト "${name}" を保存しました`,
        ko: `AI가 스크립트 "${name}" 저장함`,
        zh: `AI 已保存脚本 "${name}"`,
        vi: `AI đã lưu script "${name}"`,
        id: `AI menyimpan skrip "${name}"`,
        es: `La IA guardó el script "${name}"`,
      }[l];
    },
  },
  {
    regex: /^AI เพิ่ม Logic Nodes\s+(\d+)\s+โหนดแล้ว$/,
    format: (m, l) => {
      const n = m[1];
      return {
        en: `AI added ${n} Logic Nodes`,
        ja: `AIがLogic Nodesを ${n} 個追加しました`,
        ko: `AI가 Logic Nodes ${n}개를 추가했습니다`,
        zh: `AI 已添加 ${n} 个逻辑节点`,
        vi: `AI đã thêm ${n} Logic Nodes`,
        id: `AI menambahkan ${n} Logic Nodes`,
        es: `La IA añadió ${n} nodos lógicos`,
      }[l];
    },
  },
  {
    regex: /^AI สร้างคลิปอนิเมชั่น\s+"([^"]+)"\s+แล้ว$/,
    format: (m, l) => {
      const name = m[1];
      return {
        en: `AI created animation clip "${name}"`,
        ja: `AIがアニメーション "${name}" を作成しました`,
        ko: `AI가 애니메이션 "${name}" 생성함`,
        zh: `AI 已创建动画片段 "${name}"`,
        vi: `AI đã tạo hoạt ảnh "${name}"`,
        id: `AI membuat animasi "${name}"`,
        es: `La IA creó la animación "${name}"`,
      }[l];
    },
  },
  {
    regex: /^Bake แสงนิ่งเรียบร้อย\s*\((\d+)\s*ดวง\)$/,
    format: (m, l) => {
      const n = m[1];
      return {
        en: `Baked static lights (${n})`,
        ja: `静的ライトをベイクしました (${n})`,
        ko: `정적 조명 베이크 완료 (${n}개)`,
        zh: `已烘焙静态光照（${n} 盏）`,
        vi: `Đã bake ánh sáng tĩnh (${n})`,
        id: `Pencahayaan statis di-bake (${n})`,
        es: `Luces estáticas cocinadas (${n})`,
      }[l];
    },
  },
];

const THAI_CHAR_RE = /[\u0E00-\u0E7F]/;

/**
 * Translates a known platform UI string from Thai into `lang`.
 * Returns `raw` untouched if `lang === 'th'`, if it contains no Thai, or if it does not
 * match a known UI phrase/pattern (protecting user chat and creator-built UI).
 */
export function translateUiPhrase(raw: string, lang: AppLanguage): string {
  if (!raw || lang === 'th' || !THAI_CHAR_RE.test(raw)) return raw;
  const trimmed = raw.trim();
  if (!trimmed) return raw;

  const idx = LANG_INDEX[lang];
  const exact = EXACT_UI_PHRASES[trimmed];
  if (exact) {
    const translated = exact[idx];
    return raw.replace(trimmed, translated);
  }

  for (let i = 0; i < DYNAMIC_UI_PATTERNS.length; i++) {
    const pat = DYNAMIC_UI_PATTERNS[i];
    const match = trimmed.match(pat.regex);
    if (match) {
      return raw.replace(trimmed, pat.format(match, lang));
    }
  }

  return raw;
}
