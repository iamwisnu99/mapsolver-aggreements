export const DEFAULT_SELLER_ENTITY = 'Pengembang MAP Solver';
export const DEFAULT_AGREEMENT_VERSION = '1.0';

export function resolveSellerEntity(env = process.env) {
  const raw = String(env?.SELLER_ENTITY_NAME || '').trim();
  return raw || DEFAULT_SELLER_ENTITY;
}

export function resolveAgreementVersion(env = process.env) {
  const raw = String(env?.AGREEMENT_VERSION || '').trim();
  return raw || DEFAULT_AGREEMENT_VERSION;
}

export function formatWibDateTime(dateObj = new Date()) {
  const d = dateObj instanceof Date ? dateObj : new Date(dateObj);
  const formatted = new Intl.DateTimeFormat('id-ID', {
    timeZone: 'Asia/Jakarta',
    day: '2-digit',
    month: 'long',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false
  }).format(d);
  return `${formatted.replace(/\./g, ':')} WIB`;
}

export function getWibDateStamp(dateObj = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).format(dateObj instanceof Date ? dateObj : new Date(dateObj));
  return parts.replace(/-/g, '');
}

/**
 * Normalizes text for PDF WinAnsi encoding so user input never breaks PDF generation.
 */
export function sanitizePdfText(str) {
  return String(str || '')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\u2026/g, '...')
    .replace(/\u00A0/g, ' ')
    .replace(/[^\x20-\x7E\xA1-\xFF\n]/g, ' ')
    .replace(/[ \t]+/g, ' ')
    .trim();
}

export function buildAgreementDocument(sellerEntityName = DEFAULT_SELLER_ENTITY, version = DEFAULT_AGREEMENT_VERSION) {
  const seller = sellerEntityName || DEFAULT_SELLER_ENTITY;

  return {
    version,
    sellerEntityName: seller,
    title: 'Surat Persetujuan Penggunaan dan Pernyataan Tanggung Jawab',
    subtitle: 'Perangkat Lunak Alat Bantu Pencatatan Operasional MAP Solver',
    articles: [
      {
        number: 'Pasal 1',
        heading: 'Ruang Lingkup Perangkat Lunak (As-Is)',
        body: `MAP Solver disediakan oleh ${seller} semata-mata sebagai perangkat lunak alat bantu otomatisasi input administratif untuk mempercepat pencatatan operasional harian pengguna. Perangkat lunak disediakan dalam kondisi sebagaimana adanya (as-is) tanpa jaminan hasil tertentu, tanpa jaminan ketersediaan tanpa gangguan terhadap perubahan sistem pihak ketiga, dan bukan merupakan sistem resmi milik instansi pemerintah maupun PT Pertamina (Persero).`
      },
      {
        number: 'Pasal 2',
        heading: 'Independensi dan Kepemilikan Data Pengguna',
        body: `${seller} tidak menyediakan, menjual, mengumpulkan, maupun mendistribusikan daftar data pelanggan, Nomor Induk Kependudukan (NIK), ataupun kredensial akun operasional milik pihak mana pun. Seluruh akun login dan data pelanggan yang diproses melalui perangkat lunak diimpor secara mandiri oleh Pengguna dari data operasional sah milik Pengguna sendiri.`
      },
      {
        number: 'Pasal 3',
        heading: 'Tanggung Jawab Penuh Pengguna atas Transaksi dan Kepatuhan',
        body: `Pengguna menyatakan dan menjamin bahwa setiap pencatatan transaksi yang dijalankan menggunakan perangkat lunak dilakukan atas kehendak, pengawasan, dan otoritas Pengguna sendiri, serta mematuhi seluruh peraturan distribusi dan ketentuan perlindungan data pribadi yang berlaku di Republik Indonesia. Pengguna bertanggung jawab sepenuhnya (100%) atas keakuratan data, kesesuaian jumlah tabung, pelaporan stok, dan keabsahan setiap transaksi.`
      },
      {
        number: 'Pasal 4',
        heading: 'Pelepasan Tanggung Jawab Pengembang (Disclaimer of Liability)',
        body: `Dengan menandatangani persetujuan ini, Pengguna secara sadar membebaskan ${seller} dari segala bentuk tuntutan hukum, klaim perdata maupun pidana, kerugian finansial, selisih pencatatan, sanksi administratif, maupun penangguhan atau pemblokiran akun pihak ketiga yang timbul akibat penggunaan, kesalahan konfigurasi, kelalaian pengawasan, atau penyalahgunaan perangkat lunak oleh Pengguna maupun pihak yang diberi akses oleh Pengguna.`
      },
      {
        number: 'Pasal 5',
        heading: 'Ketentuan Lisensi dan Larangan Distribusi Ulang',
        body: `Lisensi MAP Solver bersifat personal, berlangganan sesuai periode aktif yang disepakati, dan terikat pada batas kuota perangkat terdaftar. Pengguna dilarang menggandakan, menyewakan, menjual kembali, membagikan kode lisensi melebihi kuota, memodifikasi, ataupun melakukan upaya rekayasa balik (reverse engineering). Pelanggaran ketentuan ini memberi hak kepada ${seller} untuk menonaktifkan lisensi secara sepihak tanpa pengembalian dana.`
      },
      {
        number: 'Pasal 6',
        heading: 'Keabsahan Dokumen dan Tanda Tangan Elektronik',
        body: `Pengguna menyetujui bahwa formulir persetujuan ini beserta tanda tangan digital, catatan waktu server (WIB), alamat IP, dan nilai hash kriptografi SHA-256 yang direkam secara otomatis merupakan dokumen elektronik yang sah dan mengikat sesuai Pasal 1320 dan 1338 KUHPerdata serta Undang-Undang Informasi dan Transaksi Elektronik (UU ITE) yang berlaku di Indonesia.`
      }
    ],
    consents: [
      {
        id: 'consent_own_data',
        label: 'Seluruh akun operasional dan data pelanggan (NIK) yang saya gunakan adalah milik saya atau diperoleh secara sah sesuai ketentuan yang berlaku.'
      },
      {
        id: 'consent_as_is',
        label: `Saya memahami MAP Solver adalah alat bantu input administratif (as-is) dari ${seller} dan tidak berafiliasi dengan pihak ketiga maupun instansi mana pun.`
      },
      {
        id: 'consent_liability',
        label: `Saya menanggung 100% tanggung jawab hukum, administratif, dan finansial atas seluruh transaksi, kesalahan pencatatan, maupun pemblokiran akun, serta membebaskan ${seller} dari segala tuntutan.`
      },
      {
        id: 'consent_license',
        label: 'Saya menyetujui lisensi bersifat personal dan tidak akan mendistribusikan ulang, memodifikasi, atau melakukan reverse engineering terhadap perangkat lunak.'
      }
    ]
  };
}
