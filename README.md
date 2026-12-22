This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.

## Inicio de sesión con Microsoft (Entra ID)

El equipo entra con la cuenta de la empresa: Entra ID valida a la persona y Supabase crea la sesión. Quienes no son de la empresa y ya tenían cuenta entran con su correo y contraseña; no hay registro. No hacen falta variables de entorno nuevas; todo se configura en Azure y en Supabase.

### 1. Azure → Microsoft Entra ID → App registrations

1. Crear un registro (o reutilizar uno) para **solo este directorio** (single tenant).
2. En *Authentication*, agregar la Redirect URI de tipo **Web**: `https://<ref-del-proyecto>.supabase.co/auth/v1/callback`.
3. En *Certificates & secrets*, crear un secreto y copiar su **Value** (no el Secret ID). Anotar cuándo vence: al vencer nadie podrá entrar.
4. En *API permissions* (Microsoft Graph, delegados): `openid`, `email`, `profile`, `User.Read`.
5. En *Manifest*, agregar los claims opcionales `email` y `xms_edov` al ID token ([guía de Supabase](https://supabase.com/docs/guides/auth/social-login/auth-azure)).

### 2. Supabase

1. SQL Editor: ejecutar `migrations/2026-12-21-sso-microsoft.sql` y revisar la lista de cuentas que devuelve.
2. Authentication → Providers → **Azure**: activar y pegar Client ID, el secreto y la *Azure Tenant URL* `https://login.microsoftonline.com/<tenant-id>`. **Sin la Tenant URL podría entrar cualquier cuenta de Microsoft.**
3. Authentication → URL Configuration: en *Redirect URLs* agregar `http://localhost:3000/auth/callback` y `https://<dominio-de-la-app>/auth/callback`; en *Site URL*, el dominio de la app.
4. Authentication → Hooks → **Before User Created**: elegir la función Postgres `public.only_microsoft_signups` (la crea la migración). Así nadie puede crear cuentas con correo y contraseña, ni siquiera llamando a la API.
5. Dejar **activados** el proveedor Email (lo usan las personas externas) y *Allow new users to sign up* (si se apaga, tampoco entrarían los empleados nuevos).
6. Cuando todos entren con Microsoft, quitar la contraseña a las cuentas que no la necesiten. No se puede deshacer:

   ```sql
   update auth.users set encrypted_password = '' where email not in ('persona.externa@ejemplo.com');
   ```

   Sin este paso, quien salga de la empresa podría seguir entrando con su contraseña anterior.

### Cuentas existentes

Supabase une la cuenta de Microsoft con la cuenta anterior cuando el correo es el mismo, así que se conservan pedidos, deudas y permisos. Con un correo distinto se crea una cuenta nueva y vacía.
