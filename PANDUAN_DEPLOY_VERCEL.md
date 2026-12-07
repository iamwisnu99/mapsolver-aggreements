# Panduan Deploy `map-solver-agreement` ke Vercel (Rp 0)

Portal persetujuan hukum elektronik + tanda tangan digital + generate PDF A4 + kirim otomatis ke Telegram Admin & Supabase Commercial.

---

## Langkah 1 — Buat Tabel `agreements` di Supabase Commercial (1x Saja)

1. Buka **Supabase Dashboard** pada project komersial yang sudah Anda buat untuk `map-solver-commercial`.
2. Masuk ke menu **SQL Editor** → klik **New Query**.
3. Salin seluruh isi file `database/schema_agreements.sql` lalu klik **Run**.
4. Pastikan muncul status **Success**. Tabel `agreements` sudah aktif dengan RLS terkunci penuh (role `anon`/`authenticated` tidak bisa membaca atau menulis).

---

## Langkah 2 — Deploy ke Vercel (Gratis / Hobby Tier)

### Cara A: Langsung lewat Terminal (Paling Cepat)
```powershell
cd D:\Files\Code\map-solver-agreement
npx vercel login
npx vercel --prod
```
Saat ditanya:
- *Set up and deploy?* → **Y**
- *Link to existing project?* → **N**
- *Project name?* → `map-solver-agreement`
- *In which directory is your code located?* → `./`
- *Want to modify settings?* → **N**

### Cara B: Lewat GitHub + Vercel Dashboard
1. Push folder `D:\Files\Code\map-solver-agreement` ke repository GitHub private Anda.
2. Buka [vercel.com/new](https://vercel.com/new) → Import repository tersebut → klik **Deploy**.

---

## Langkah 3 — Isi Environment Variables di Vercel Dashboard

Buka **Vercel Dashboard → Project `map-solver-agreement` → Settings → Environment Variables**, lalu tambahkan variabel berikut (centang **Production, Preview, Development**):

| Key | Nilai | Keterangan |
| --- | --- | --- |
| `SUPABASE_URL` | `https://xxxx.supabase.co` | Sama dengan `map-solver-commercial` |
| `SUPABASE_SECRET_KEY` | `sb_secret_...` | Secret Key dari Supabase Commercial |
| `ADMIN_TG_BOT_TOKEN` | `123456:AAF...` | Token Bot Telegram Admin Anda |
| `ADMIN_TG_CHAT_ID` | `123456789` | Chat ID Telegram Anda |
| `SELLER_ENTITY_NAME` | *(opsional)* | Kosongkan untuk default **`Pengembang MAP Solver`**, atau isi nama brand/usaha Anda |
| `AGREEMENT_VERSION` | `1.0` | Opsional (default `1.0`) |

Setelah semua variabel disimpan, masuk ke tab **Deployments** → klik menu `...` pada deployment terakhir → pilih **Redeploy** agar variabel langsung aktif.

---

## Langkah 4 — Uji Coba End-to-End

1. Buka URL Vercel Anda (misal `https://map-solver-agreement.vercel.app`) dari **HP maupun PC**.
2. Isi data uji coba, centang seluruh **4 pernyataan**, buat tanda tangan di kanvas, lalu klik **Setujui dan terbitkan PDF**.
3. Pastikan:
   - File **PDF A4** otomatis terunduh dan bisa dibuka/dicetak dengan rapi (tanda tangan, pasal-pasal, timestamp WIB, IP Address, dan hash SHA-256 terlihat jelas).
   - **Bot Telegram Admin Anda** langsung menerima notifikasi beserta **lampiran file PDF** + perintah `/newlicense` siap salin.
   - Klik tombol **Verifikasi dokumen** di pojok kanan atas website lalu masukkan Nomor Dokumen `AGR-...` → harus muncul status **Dokumen tercatat sah di server**.

---

## Opsional: Pasang Custom Domain Gratis di Vercel
Di **Vercel Dashboard → Settings → Domains**, Anda bisa menambahkan subdomain dari domain yang sudah Anda miliki (misal `legal.domainanda.com` atau `setuju.domainanda.com`) lalu tambahkan CNAME record sesuai instruksi Vercel — **Rp 0** beserta SSL HTTPS otomatis.
