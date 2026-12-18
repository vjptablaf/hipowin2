# Guía: preparar una base Neon para Tabla Fija (hipowin2)
### Esquemas `auth` y `extensions`, `pgcrypto`, usuarios y login

> **Aclaración importante.** Los esquemas `auth` (con `auth.users`) y `extensions` que ves en tu Neon **no los creé yo**. Llegaron así al copiar la base desde Supabase, que siempre usa esos dos esquemas. En esta conversación solo **ajustamos** lo que faltaba para que funcionaran en Neon.
>
> Esta guía explica qué es cada cosa, qué hicimos y cómo dejar lista **desde cero** una base Neon nueva (por ejemplo, otra rama o un proyecto nuevo).

---

## 0. Conceptos rápidos

| Elemento | Qué es | Para qué lo usa la app |
|---|---|---|
| Esquema `public` | Donde viven tus tablas (`users`, `profiles`, `user_roles`, `races`…) | Todo el login y los datos de la app |
| Esquema `auth` | Esquema propio de Supabase; trae `auth.users` | Las tablas copiadas de Supabase apuntan a `auth.users` con claves foráneas |
| Esquema `extensions` | Esquema donde Supabase instala extensiones | Ahí quedó instalada `pgcrypto` |
| Extensión `pgcrypto` | Funciones de cifrado de PostgreSQL | `crypt()` y `gen_salt('bf')` guardan y comprueban las claves |
| `search_path` | Lista de esquemas donde PostgreSQL busca tablas y funciones sin prefijo | La app llama a `crypt()` sin prefijo, así que `extensions` debe estar en la lista |

---

## 1. Dónde ejecutar todo

1. Entra en **console.neon.tech** y abre tu proyecto.
2. Elige la **rama** correcta (en tu caso `br-sweet-mouse-…`).
3. En el menú izquierdo, abre **SQL Editor**.
4. Arriba, verifica que la base seleccionada sea **neondb**.
5. Pega cada bloque y pulsa **Run** (o Ctrl + Enter).

> ⚠️ **No pulses _Explain_ ni _Explain (Analyze)_.** Esos botones anteponen `EXPLAIN (...)` a tu SQL, y comandos como `CREATE EXTENSION` dan `syntax error at or near "EXTENSION"`. Ese fue el primer error que tuvimos.

Ejecuta los bloques **uno por uno**, en orden.

---

## 2. Revisar qué tienes ya

Antes de crear nada, comprueba el estado actual:

```sql
-- ¿Qué esquemas existen?
SELECT schema_name FROM information_schema.schemata
WHERE schema_name IN ('public', 'auth', 'extensions');

-- ¿Dónde está instalada pgcrypto?
SELECT e.extname, n.nspname AS esquema
FROM pg_extension e JOIN pg_namespace n ON n.oid = e.extnamespace
WHERE e.extname = 'pgcrypto';

-- ¿Existen crypt y gen_salt, y en qué esquema?
SELECT n.nspname AS esquema, p.proname AS funcion
FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE p.proname IN ('crypt', 'gen_salt');

-- ¿Qué search_path usa esta sesión?
SHOW search_path;
```

**En tu base el resultado fue:** `pgcrypto` en `extensions`, `crypt`/`gen_salt` en `extensions` y `search_path = "$user", public`. Por eso `gen_salt` "no existía": PostgreSQL no buscaba en `extensions`.

Si en una base nueva algo **no aparece**, créalo con los pasos siguientes. Si ya existe, sáltate ese paso.

---

## 3. Crear el esquema `extensions` y la extensión `pgcrypto`

Solo hace falta en una base **nueva** que no venga de Supabase:

```sql
CREATE SCHEMA IF NOT EXISTS extensions;
CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions;
```

**Prueba que funciona** (debe devolver un texto largo que empieza por `$2a$`):

```sql
SELECT extensions.crypt('prueba', extensions.gen_salt('bf'));
```

> **Por qué no la movimos a `public`:** probamos `ALTER EXTENSION pgcrypto SET SCHEMA public;` y dio `must be owner of function digest`. Las funciones pertenecen al usuario que hizo la restauración desde Supabase, no a `neondb_owner`. No hace falta moverlas; basta con el paso 4.

---

## 4. Hacer que PostgreSQL encuentre las funciones (`search_path`)

Este fue **el ajuste clave**. Le dice a la base que busque en `public` y luego en `extensions`:

```sql
ALTER ROLE neondb_owner SET search_path = public, extensions;
ALTER DATABASE neondb SET search_path = public, extensions;
```

- `neondb_owner` es el usuario de tu `DATABASE_URL` (el texto entre `postgresql://` y los dos puntos). Si el tuyo es otro, cambia el nombre.
- `neondb` es el nombre de la base.

**Comprueba que se guardó:**

```sql
SELECT r.rolname, d.datname, s.setconfig
FROM pg_db_role_setting s
LEFT JOIN pg_roles r ON r.oid = s.setrole
LEFT JOIN pg_database d ON d.oid = s.setdatabase;
```

Debe aparecer `search_path=public, extensions` dos veces, como en tu resultado.

> El cambio vale para **conexiones nuevas**. Recarga la página de Neon para que el SQL Editor lo tome. La app de Vercel abre una conexión nueva en cada petición, así que lo toma sola.

---

## 5. El esquema `auth` y la tabla `auth.users`

### 5.1 Si tu base viene de Supabase (tu caso)
Ya existen. Puedes ver sus columnas (`instance_id`, `id`, `aud`, `role`, `email`…) en **Tables → auth → users**. Está **vacía**, y es normal: la app **no** la usa para el login. El login usa `public.users`.

### 5.2 Si es una base nueva y quieres correr las migraciones de Supabase
Las migraciones de `supabase/migrations` hacen referencia a `auth.users` y a la función `auth.uid()`. En Neon no existen, así que hay que crear versiones mínimas:

```sql
CREATE SCHEMA IF NOT EXISTS auth;

CREATE TABLE IF NOT EXISTS auth.users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text UNIQUE,
  created_at timestamptz DEFAULT now()
);

-- Sustituto de auth.uid() de Supabase (en Neon devuelve NULL salvo que se configure)
CREATE OR REPLACE FUNCTION auth.uid() RETURNS uuid
LANGUAGE sql STABLE AS $$
  SELECT NULLIF(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;

-- Los roles que usan las políticas RLS de Supabase
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    CREATE ROLE authenticated NOLOGIN;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    CREATE ROLE anon NOLOGIN;
  END IF;
END $$;
```

> Las políticas RLS no afectan a tu app en Vercel: se conecta como `neondb_owner`, que es dueño de las tablas y no está sujeto a RLS.

---

## 6. La tabla de login `public.users`

La ruta `/api/db` busca usuarios aquí. En tu base ya existe con estas columnas: `id`, `email`, `password_hash`, `activo`, `created_at`. Para una base nueva:

```sql
CREATE TABLE IF NOT EXISTS public.users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text UNIQUE NOT NULL,
  password_hash text,
  activo boolean DEFAULT true,
  created_at timestamptz DEFAULT now()
);
```

**Comprobar las columnas:**

```sql
SELECT column_name, data_type
FROM information_schema.columns
WHERE table_schema = 'public' AND table_name = 'users';
```

---

## 7. Hacer que `profiles` y `user_roles` apunten a `public.users`

Las tablas copiadas de Supabase tienen claves foráneas hacia `auth.users`. Como los usuarios nuevos se crean en `public.users`, el **registro** ("Crear cuenta") fallará con un error de `foreign key` si siguen apuntando a `auth.users`.

**7.1 Ver a qué apuntan:**

```sql
SELECT conrelid::regclass AS tabla, conname AS restriccion,
       confrelid::regclass AS apunta_a
FROM pg_constraint
WHERE contype = 'f' AND confrelid = 'auth.users'::regclass;
```

**7.2 Cambiar las de `profiles` y `user_roles`.** Usa los nombres reales de la columna `restriccion` del paso anterior. Estos son los nombres habituales:

```sql
ALTER TABLE public.profiles  DROP CONSTRAINT IF EXISTS profiles_id_fkey;
ALTER TABLE public.profiles  ADD  CONSTRAINT profiles_id_fkey
  FOREIGN KEY (id) REFERENCES public.users(id) ON DELETE CASCADE;

ALTER TABLE public.user_roles DROP CONSTRAINT IF EXISTS user_roles_user_id_fkey;
ALTER TABLE public.user_roles ADD  CONSTRAINT user_roles_user_id_fkey
  FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;
```

Si el `ADD CONSTRAINT` falla porque ya hay filas sin usuario en `public.users`, ejecuta solo los `DROP` y avísame.

Repite lo mismo para otras tablas de la lista que guarden usuarios (por ejemplo `races.owner_id`, `tickets.player_id`, `profiles.banquero_id`), apuntándolas a `public.users(id)`.

---

## 8. El rol `superadmin`

El tipo `app_role` original solo tenía `admin`, `banquero` y `jugador`:

```sql
ALTER TYPE public.app_role ADD VALUE IF NOT EXISTS 'superadmin';
```

> Ejecútalo **solo**, sin otros comandos en el mismo Run. PostgreSQL no deja usar el valor nuevo en la misma transacción.

---

## 9. Crear el superadmin

Cambia `TU_CLAVE` por tu clave. Usamos el prefijo `extensions.` para que funcione aunque el `search_path` aún no esté aplicado:

```sql
INSERT INTO public.users (email, password_hash, activo)
VALUES ('superadmin@gmail.com',
        extensions.crypt('TU_CLAVE', extensions.gen_salt('bf')),
        true)
RETURNING id;
```

Dale el rol:

```sql
INSERT INTO public.user_roles (user_id, role)
SELECT id, 'superadmin'::public.app_role
FROM public.users WHERE email = 'superadmin@gmail.com';
```

Y su perfil (si no existe):

```sql
INSERT INTO public.profiles (id, email, display_name)
SELECT id, email, 'Superadmin' FROM public.users
WHERE email = 'superadmin@gmail.com'
ON CONFLICT (id) DO NOTHING;
```

**Comprobar la clave** (debe devolver `true`):

```sql
SELECT email,
       password_hash = crypt('TU_CLAVE', password_hash) AS clave_correcta
FROM public.users WHERE email = 'superadmin@gmail.com';
```

En tu captura, `user_roles` ya muestra la fila `superadmin` creada el 18-12-2026 a las 07:06.

**Cambiar una clave más adelante:**

```sql
UPDATE public.users
SET password_hash = crypt('CLAVE_NUEVA', gen_salt('bf'))
WHERE email = 'superadmin@gmail.com';
```

---

## 10. Lo que no se arregla en Neon: el código

El error 500 `Xs(...).query is not a function` venía del código, no de la base. En `src/routes/api/db.ts`, dentro de `runQuery`, cambia:

```ts
const rows = (await sqlClient.query(sql, params)) as Record<string, unknown>[];
```

por:

```ts
const rows = (await sqlClient(sql, params)) as Record<string, unknown>[];
```

La versión `0.10` de `@neondatabase/serverless` no tiene `.query()`.

Y en **Vercel → Settings → Environment Variables** debe existir `DATABASE_URL` con la cadena de conexión de Neon. Después de cambiarla, haz **Redeploy**.

---

## 11. Diagnóstico rápido si vuelve a fallar

En la app, abre DevTools → **Console** y ejecuta:

```js
fetch('/api/db',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({action:'login',email:'prueba@x.com',password:'x'})}).then(r=>r.text()).then(console.log)
```

| Mensaje | Causa | Solución |
|---|---|---|
| `Correo o clave incorrectos` | Todo funciona; el usuario de prueba no existe | Nada que arreglar |
| `DATABASE_URL is not set` | Falta la variable en Vercel | Paso 10 |
| `function crypt(...) does not exist` / `gen_salt` | `search_path` sin `extensions` | Paso 4 |
| `relation "public.users" does not exist` | Falta la tabla | Paso 6 |
| `...query is not a function` | Código con `.query()` | Paso 10 |
| `violates foreign key constraint` (al registrarse) | `profiles`/`user_roles` apuntan a `auth.users` | Paso 7 |
| `invalid input value for enum app_role: "superadmin"` | Falta el rol | Paso 8 |

---

## Resumen de lo que hicimos en tu base

1. Vimos que `pgcrypto` estaba en el esquema `extensions` (herencia de Supabase).
2. Intentamos moverla a `public`, pero no se pudo por permisos.
3. Añadimos `extensions` al `search_path` del usuario `neondb_owner` y de la base `neondb`.
4. Creamos el superadmin en `public.users` con `extensions.crypt(...)` y le dimos el rol `superadmin`.
5. Encontramos que el 500 venía de `sqlClient.query(...)` en `db.ts`.

> 🔒 En el chat quedó visible una clave real. Cámbiala con el `UPDATE` del paso 9.
