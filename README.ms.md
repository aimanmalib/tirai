<p align="center"><img src="brand/logo-512.png" width="112" height="112" alt="Tirai"></p>

<h1 align="center">Tirai</h1>

<p align="center"><b>Meter pintar anda tahu bila anda di rumah. Tirai memeterai setiap bacaan supaya hanya utiliti anda boleh membukanya.</b><br>
<a href="https://tirai.sasateguh.com/?lang=ms"><b>demo langsung</b></a> · <a href="https://tirai.sasateguh.com/video/tirai.mp4"><b>video demo</b></a> · <a href="#juri-dalam-2-minit">juri dalam 2 minit</a> · <a href="README.md">English</a> · <a href="AI_USAGE.md">penggunaan AI</a><br>
Dibina di Malaysia oleh <a href="https://aimanmalib.com">Aiman Malib</a> · <a href="https://sasateguh.com">Sasa Teguh</a></p>

<p align="center"><a href="https://tirai.sasateguh.com/video/tirai.mp4"><b>▶︎ video demo, 89 s</b></a> · <a href="docs/tirai-judges.pdf"><b>pek juri (PDF, 2 halaman, Inggeris)</b></a> · <a href="https://tirai.sasateguh.com/?lang=ms"><b>demo langsung, tanpa dompet</b></a> · <a href="#juri-dalam-2-minit"><b>juri dalam 2 minit</b></a></p>

<p align="center"><b>1,040 panggilan bermusuh terhadap kontrak hidup, 0 diterima</b> (disimulasi dengan eth_call, <a href="evidence/adversarial-2026-12-02.json">bukti</a>; 60 lagi setiap jam dalam CI, <a href="README.md#hostile-calls-against-the-live-contract">cara</a>) <a href="https://github.com/aimanmalib/tirai/actions/workflows/hostile.yml"><img src="https://github.com/aimanmalib/tirai/actions/workflows/hostile.yml/badge.svg" alt="Panggilan bermusuh, setiap jam"></a></p>

<p align="center"><img src="docs/images/screenshot-mobile-ms.png" width="220" alt="Laman Tirai dalam Bahasa Melayu pada iPhone"></p>

Meter pintar melaporkan berapa banyak elektrik rumah guna setiap setengah jam. Lengkung itu peribadi: garis rata dari
pukul lapan pagi bermakna tiada orang di rumah, lonjakan pukul enam petang bermakna ada orang memasak. Penyelidik
menunjukkan pada 2010 bahawa statistik biasa boleh mengeluarkan rutin tidur, waktu makan dan bilangan penghuni daripada
data meter ([Molina-Markham et al., BuildSys '10](https://dl.acm.org/doi/10.1145/1878431.1878446)).

Tirai:

- Utiliti menerbitkan kunci penyulitan pasca-kuantum (ML-KEM-1024) di QoreChain, diikat kepada identiti ML-DSA-87nya.
- Meter memeterai setiap hari bacaan **dalam pelayar** kepada alamat utiliti, dan menandatangani bait yang dimeterai
  dengan kunci ML-DSA-87 miliknya.
- Rantai hanya menyimpan hash, selepas precompile `pqcVerify` menerima tandatangan meter.
- Konsol utiliti menyahsulit **dalam pelayar**, kemudian menyemak hash di rantai dan tandatangan meter.
- Isi rumah boleh membenarkan juruaudit tenaga membaca hari tertentu untuk tempoh terhad, dan menarik balik kebenaran itu.

Dibina untuk **Build Before Q-Day: The QoreChain Developer Fest**, trek Encrypted Apps, pada 2 Disember 2026 (UTC). Versi yang dihantar: **1.2.0** (tag git `v1.2.0`, [CHANGELOG](CHANGELOG.md)).

## Juri dalam 2 minit

1. Buka <https://tirai.sasateguh.com/?lang=ms>. Tekan **Pasang meter**, kemudian **Meterai semalam**: dua transaksi testnet
   sebenar, kira-kira 10 saat setiap satu, tanpa dompet.
2. Tekan **Buka dengan kunci utiliti**: hari itu terbuka dalam pelayar anda, hashnya sama dengan lejar dan tandatangan
   ML-DSA-87 meter sah. Kemudian tekan **Suruh relay menipu**: pelayar enggan memeterai kepada kad yang diusik.

Langkah penuh menyusul.

1. Buka <https://tirai.sasateguh.com/?lang=ms> dan tekan **Tarik tirai**.
2. Di bawah **Cuba dalam lima langkah**: pasang meter, meterai semalam, buka dengan kunci utiliti, cuba sebagai
   pengintip, beri juruaudit sejam, buka sebagai juruaudit, dan tarik balik. Setiap tulisan ialah transaksi sebenar
   dengan pautan ke penjelajah QoreChain pada testnet.
3. Baca kontrak [`contracts/src/TiraiLedger.sol`](contracts/src/TiraiLedger.sol).
4. Anda tidak perlu mempercayai laman: `pnpm verify` tanpa kunci menyemak kunci dan kad penerima di rantai, kemudian setiap
   hari yang dimeterai dan setiap kebenaran berbanding hash dan tandatangan ML-DSA-87 di rantai ([`evidence/verify.txt`](evidence/verify.txt)).

## Suruh relay menipu

Di bawah langkah 2, butang **Suruh relay menipu** meminta kad penerima utiliti daripada relay, dan relay menjawab dengan kad
sebenar yang kunci X25519nya ditukar kepada kunci relay. Pelayar menyemak kad dengan kunci secp256k1 dan ML-DSA-87 utiliti
di rantai dan enggan memeterai (`CARD_INVALID`). Relay juga tidak boleh menukar kunci ML-KEM-1024, kerana pelayar membacanya
terus dari daftar kunci rantai. Di bawah langkah 4, **Pecahkan X25519 (penyerang kuantum)** cuba membuka sampul dengan kunci peribadi
X25519 sebenar utiliti tanpa kunci peribadi ML-KEM-1024nya, dan sampul kekal tertutup.

## Bukti di testnet

TiraiLedger [`0xf0bf5d45a474db5ac80eece7cfb154e5d24d90b9`](https://explore.qore.network/address/0xf0bf5d45a474db5ac80eece7cfb154e5d24d90b9?network=testnet) di `qorechain-diana`. Akaun utiliti
`qor1zde7r3vz8ml578j63grvg0henwgp7ulkat7l54` dan juruaudit `qor1q6u6znuz48yr8ltp4p7v9f3j2zwh2m7hrpu4cf` mendaftar kunci
ML-DSA-87 dan ML-KEM-1024. Semua hash transaksi ada dalam [README bahasa Inggeris](README.md#proof-on-testnet) dan [`evidence/`](evidence/).

## Jalankan

```bash
pnpm install --frozen-lockfile
(cd contracts && forge build && forge test)
pnpm build
```

Langkah penuh untuk salinan sendiri di testnet ada dalam [README bahasa Inggeris](README.md#run-it).

## Ujian

34 ujian Foundry (31 unit, 3 fuzz), 4 invarian, 26 ujian vitest, dan 2 ujian Playwright bagi setiap pelayar (Chromium
dan WebKit iPhone 13). Ujian rantai Playwright menekan seluruh laluan demo dengan transaksi sebenar.

## Had

- Demo menerbitkan kunci nyahsulit utiliti dan juruaudit supaya sesiapa boleh memainkan peranan mereka. Kunci akaun tidak diterbitkan.
- Bacaan disimulasi dalam pelayar; meter sebenar menyimpan kuncinya dalam perkakasan.
- Sebaik juruaudit membuka satu hari, mereka sudah melihatnya; rantai tidak boleh menariknya balik.
- Relay boleh enggan menghantar, tetapi tidak boleh membaca, mengubah atau memalsukan bacaan.
- Testnet sahaja.

## Penggunaan AI

Saya pembina solo di Malaysia. Saya membina Tirai dengan ejen pengekodan AI, dan [AI_USAGE.md](AI_USAGE.md) menerangkan caranya.

## Lesen

Apache-2.0. Lihat [LICENSE](LICENSE) dan [NOTICE](NOTICE).
