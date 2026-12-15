---
trigger: always_on
---

# Project Rules

1. **Mimari:** `/web` altında Next.js (App Router + TypeScript + Tailwind CSS; Poppins fontu ve soft periwinkle/peach renk paleti), `/api` altında Express + TypeScript + SQLite (better-sqlite3) olacak.
2. **Güvenlik & Veri:** Tarayıcı doğrudan veritabanına veya Google Books API'ye bağlanmaz; istekler Next.js rewrite ile `/api` sunucusuna gider. Şifreler `bcrypt` ile hash'lenir, oturumlar `httpOnly` cookie içindeki JWT ile yönetilir. Tüm SQL sorgularında `?` parametresi kullanılır ve her kitap işleminde sunucu tarafında `user_id` sahiplik kontrolü yapılır.
3. **Geliştirme & Test:** Her özellik için `Vitest` ve `Supertest` ile test yaz. Önce `/api` (backend) geliştirilip test edilecek, ardından `/web` (frontend) ekranlarına geçilecek.
