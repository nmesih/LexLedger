# ⚖️ LexLedger — Hukuk Bürosu Yönetim ve Finans Takip Sistemi

<p align="center">
  <img src="resources/icon.png" width="128" height="128" alt="LexLedger Logo" />
</p>

<p align="center">
  <strong>Avukatlar ve hukuk büroları için modern, hızlı, güvenli ve %100 yerel büro yönetim uygulaması.</strong>
</p>

<p align="center">
  <a href="https://github.com/nmesih/LexLedger/releases/latest"><img src="https://img.shields.io/github/v/release/nmesih/LexLedger?color=gold&label=S%C3%BCr%C3%BCm" alt="Release" /></a>
  <img src="https://img.shields.io/badge/Platform-macOS%20%7C%20Windows-blue" alt="Platforms" />
  <img src="https://img.shields.io/badge/Gizlilik-%25100%20Yerel%20Veri-success" alt="Gizlilik" />
  <img src="https://img.shields.io/badge/Lisans-MIT-lightgrey" alt="Lisans" />
</p>

---

## 🇬🇧 English summary

**LexLedger** is an offline-first desktop app for law firms (macOS and Windows). It keeps clients, case files, hearing calendars and fee/expense accounting in one place, and **all data stays on your own machine** in a local SQLite database: no cloud, no third-party servers.

**Highlights**
- **Today screen:** opens on a single daily timeline: today's hearings, deadlines and overdue instalments, with one-click "mark done" / "collect" and a 7-day outlook.
- **Hearing calendar:** bulk-imports `.ics` files exported from UYAP (the Turkish national judiciary portal), skips duplicates, lists upcoming hearings in order.
- **Clients and case files:** client cards, court and case numbers, case stage tracking, per-client balance at a glance.
- **Finance:** fee agreements, instalment payments with receipt notes (a payment entered without picking an instalment automatically reduces the oldest open ones), expense tracking, receivables aging (0–30 / 31–60 / 61–90 / 90+ days), per-client account statements with PDF export, PDF reports.
- **Privacy mode:** one click masks every monetary total on screen, for when a client or guest is in the room.
- **Hearing-minutes radar:** paste a hearing record and it extracts the next hearing and the statutory deadlines (weekend-shifting calculation under Turkish civil procedure). The text is processed in memory only and never written to disk.
- **Safety:** the database is encrypted at rest (SQLCipher; the key is held by the OS keystore), plus automatic local backup on every launch, with optional passphrase-encrypted backups and restore.

**Stack:** Electron, React 18, TypeScript, Tailwind CSS, better-sqlite3-multiple-ciphers (SQLCipher), Recharts, jsPDF. Unit tests run in CI.

**Run from source** (Node.js 22+ required):

```bash
git clone https://github.com/nmesih/LexLedger.git
cd LexLedger
npm install
npm run dev
```

The app interface and the rest of this README are in Turkish. ⬇️ *Türkçe dokümantasyon aşağıdadır.*

## 📸 Screenshots / Ekran Görüntüleri

*All data shown is fictional demo data. / Görüntülerdeki tüm veriler uydurma demo verisidir.*

| Dashboard | Hearing calendar / Takvim |
| :---: | :---: |
| <img src="docs/screenshots/dashboard.png" alt="Dashboard" /> | <img src="docs/screenshots/calendar.png" alt="Hearing calendar" /> |

<p align="center">
  <img src="docs/screenshots/fees.png" width="80%" alt="Fees and payments" />
</p>

---

## 📌 Genel Bakış

**LexLedger**, hukuk bürolarının müvekkil ilişkilerini, dava dosyalarını, duruşma takvimlerini ve finansal akışlarını (vekalet ücretleri, tahsilatlar, masraflar) tek bir modern arayüzden kolayca yönetmelerini sağlayan masaüstü uygulamasıdır.

Tüm verileriniz **kendi bilgisayarınızda yerel olarak (SQLite)** saklanır. Hiçbir buluta veya üçüncü taraf sunucuya veri aktarılmaz. İnternet bağlantınız olmasa bile tam performansla çalışır.

---

## ✨ Temel Özellikler

### 🌅 0. Bugün Ekranı
* Uygulama **"Bugün"** ekranıyla açılır: günün duruşmaları, kesin süreler ve vadesi geçmiş taksitler tek bir zaman çizelgesinde toplanır.
* Satırdan tek tıkla işi tamamlandı işaretleyebilir veya taksit için müvekkil sayfasına geçip tahsilat girebilirsiniz.
* "Önümüzdeki 7 gün" kartı ve tek satırlık mali özet (tutarlar varsayılan olarak gizli) bulunur. Ayrıntılı finans görünümü **Mali Durum** sayfasındadır.

### 📅 1. UYAP Takvim Entegrasyonu ve Duruşma Takibi
* **Tek Tıkla UYAP Aktarımı:** UYAP Portal'dan indirilen toplu `.ics` takvim dosyalarını saniyeler içinde içeri aktarır.
* **Akıllı Mükerrer Kayıt Filtresi:** Aynı duruşma tekrar yüklendiğinde mükerrer kayıt oluşmasını engeller.
* **Manuel Duruşma Yönetimi:** Harici duruşmaları ve ara kararları elle ekleyebilir, güncelleyebilir veya silebilirsiniz.
* **Zaman Çizelgesi & Hatırlatıcı:** Yaklaşan duruşmaları tarih ve saat sırasına göre listeler.

### 👥 2. Müvekkil ve Dava Dosyası Yönetimi
* **Detaylı Müvekkil Kartları:** İletişim bilgileri, T.C./VKN ve notlar.
* **Dosya Takibi:** Mahkeme adı, dosya/esas numarası, dava türü ve aşama durumu (Açık, Karara Çıktı, Temyiz, Kapandı).
* **Tek Bakışta Durum:** Her müvekkilin aktif davalarını ve finansal bakiyesini aynı ekranda görme.

### 💰 3. Finans, Vekalet Ücreti ve Masraf Takibi
* **Vekalet Ücreti Sözleşmeleri:** Dosya veya müvekkil bazlı ücret anlaşmaları.
* **Parçalı / Taksitli Tahsilat:** Alınan ödemeleri makbuz veya dekont notlarıyla işleme, kalan bakiyeyi anlık hesaplama. Taksit seçmeden girilen tahsilat, vadesi en eski açık taksitlerden otomatik düşülür; tahsilat silinirse geri alınır.
* **Alacak Yaşlandırma:** Mali Durum sayfasında vadesi geçmiş bakiyeler 0–30 / 31–60 / 61–90 / 90+ gün dilimlerinde ve en çok borcu olan müvekkillerle gösterilir.
* **Cari Hesap Ekstresi:** Müvekkil sayfasındaki "Cari Ekstre" sekmesinde ücretler ve büronun ödediği masraflar (borç) ile tahsilat ve iadeler (alacak) yürüyen bakiyeyle listelenir; tarih aralığı seçip PDF olarak dışa aktarabilirsiniz.
* **Gider & Masraf Kayıtları:** Dava ve büro harcamalarını sınıflandırarak takip etme.

### 👁️ 4. Gizlilik & Maskeleme Modu (Privacy Mode)
* Yanınızda bir müvekkil veya misafir varken finansal durumunuzun görünmesini istemediğiniz anlar için tasarlandı.
* Bugün, Mali Durum, Müvekkil, Ücretler, Ofis Giderleri ve Raporlar ekranlarındaki tutarlar tek tıkla gizlenir (`•••••• ₺`). Seçiminiz tüm ekranlarda geçerlidir ve uygulama yeniden açıldığında hatırlanır. Ödeme ve ücret giriş pencereleri gerçek tutarları gösterir.

### 📄 5. Profesyonel PDF Raporlama
* Büro finansal özetini, tahsilat oranlarını ve müvekkil bakiyelerini tek tıkla PDF olarak dışa aktarın.
* Tam Türkçe karakter desteği ve yüksek çözünürlüklü şık tasarım.

### ⚙️ 6. Kişiselleştirilebilir Büro Profili
* Ayarlar sayfasından büronuzun adını (`Örn: Adınız Hukuk Bürosu`) özelleştirin; tüm menülerde ve resmi raporlarda kendi unvanınız yer alsın.

### 🧠 7. Zabıt & Süre Radarı (HMK Duruşma Analizi)
* Duruşma zaptı metnini yapıştırarak sonraki duruşma ve kesin süreleri (hafta sonu kaydırmalı HMK hesabı ile) tek tıkla takvime işleme.
* Tutanak metni diske veya sunucuya kaydedilmez; işlem tamamen bilgisayarın geçici belleğinde gerçekleşir.

---

## 📥 İndir ve Kur

İşletim sisteminize uygun en güncel kurulum dosyasını doğrudan indirebilirsiniz:

| Platform | Kurulum Dosyası | İndir |
| :--- | :--- | :--- |
| 🍏 **macOS (Apple Silicon)** | M1, M2, M3, M4 işlemcili Mac'ler | [LexLedger-1.1.0-arm64.dmg](https://github.com/nmesih/LexLedger/releases/latest/download/LexLedger-1.1.0-arm64.dmg) |
| 🍏 **macOS (Intel)** | Intel işlemcili Mac'ler | [LexLedger-1.1.0.dmg](https://github.com/nmesih/LexLedger/releases/latest/download/LexLedger-1.1.0.dmg) |
| 🪟 **Windows** | Windows 10 & 11 (64-bit) | [LexLedger.Setup.1.1.0.exe](https://github.com/nmesih/LexLedger/releases/latest/download/LexLedger.Setup.1.1.0.exe) |

> ℹ️ Tüm geçmiş ve güncel sürümler için [Releases](https://github.com/nmesih/LexLedger/releases) sayfasını ziyaret edebilirsiniz.

### Kurulum Sırasında İpuçları
* **Mac'te:** `.dmg` dosyasını açıp uygulamayı `Applications` (Uygulamalar) klasörüne sürükleyin. İlk açılışta *"Geliştirici doğrulanamadı"* uyarısı çıkarsa dosyaya `Sağ Tık -> Aç` demeniz yeterlidir.
* **Windows'ta:** İndirilen `.exe` dosyasına çift tıklayarak kurulumu tamamlayın. Windows SmartScreen uyarısı çıkarsa *"Ek Bilgi"*ye tıklayıp *"Yine de Çalıştır"*ı seçin.

---

## 🔒 Güvenlik ve Gizlilik Garantisi

* **Sıfır Bulut Bağımlılığı:** Verileriniz asla internete veya harici sunuculara yüklenmez.
* **Yerel Veritabanı:** Tüm veriler kullanıcının bilgisayarında, diskte şifreli (SQLCipher) bir SQLite dosyasında saklanır; şifreleme anahtarı işletim sisteminin anahtar zincirinde tutulur.
* **Otomatik Yedekleme:** Uygulama her açıldığında veritabanının otomatik yerel yedeğini oluşturur; eski yedekler kademeli saklanır (son 30 gün için günlük, sonrası için aylık). Yedek dosyaları varsayılan olarak şifresizdir; Ayarlar'dan kurtarma parolasıyla şifrelemeyi açabilirsiniz.
* **PIN Koruması:** Yanlış PIN denemeleri kalıcı olarak sayılır ve kilitlenir (uygulama yeniden başlatılsa da sıfırlanmaz); ekran kilitlendiğinde veya bilgisayar uykuya geçtiğinde uygulama kilitlenir.
* **Mevcut kullanıcılar için not (v1.1.0):** İlk açılışta eski veritabanı otomatik olarak şifrelenir. Bu işlem geri alınamaz; eski bir sürüme dönmek isterseniz önce Ayarlar > Sistem Yedekleme'den yedek alın.

---

## 🛠️ Geliştirici Kılavuzu (Development)

Projeyi kendi bilgisayarınızda geliştirmek veya kaynak koddan çalıştırmak için:

### Gereksinimler
* [Node.js](https://nodejs.org/) (v22 veya üzeri)
* `npm`

### Kurulum ve Çalıştırma
```bash
# Depoyu klonlayın
git clone https://github.com/nmesih/LexLedger.git
cd LexLedger

# Bağımlılıkları yükleyin
npm install

# Geliştirme modunda başlatın
npm run dev
```

### Derleme ve Paketleme
```bash
# Projeyi derleyin
npm run build

# Mac için paketleyin (.dmg)
npm run build:mac

# Windows için paketleyin (.exe)
npm run build:win
```

### Kullanılan Teknolojiler
* **Masaüstü Çatısı:** Electron 44 + Electron Vite
* **Arayüz:** React 18, TypeScript, Tailwind CSS
* **Veritabanı:** better-sqlite3-multiple-ciphers (SQLCipher uyumlu)
* **İkonlar & Grafikler:** Lucide React, Recharts
* **Raporlama:** jsPDF + jsPDF-AutoTable

---

## 📄 Lisans

Bu proje MIT lisansı ile lisanslanmıştır. Detaylar için `LICENSE` dosyasına bakabilirsiniz.
