import { Resend } from "resend";

let resend: Resend | null = null;

function getResend(): Resend | null {
  if (!process.env.RESEND_API_KEY) return null;
  if (!resend) {
    resend = new Resend(process.env.RESEND_API_KEY);
  }
  return resend;
}

const FROM_EMAIL = process.env.RESEND_FROM_EMAIL || "Neonomos <noreply@neonomos.com>";

export async function sendVerificationEmail(
  email: string,
  token: string
): Promise<boolean> {
  const verifyUrl = `${process.env.NEXTAUTH_URL}/auth/verificar-email?token=${token}`;
  const client = getResend();

  if (!client) {
    if (process.env.NODE_ENV !== "production") {
      console.log(`[email-verification] URL for ${email}: ${verifyUrl}`);
    }
    return true;
  }

  const { error } = await client.emails.send({
    from: FROM_EMAIL,
    to: email,
    subject: "Confirma tu correo — Neonomos",
    html: `
      <div style="font-family: sans-serif; max-width: 480px; margin: 0 auto; padding: 32px 16px;">
        <h2 style="color: #1a1a1a;">Bienvenido a Neonomos</h2>
        <p style="color: #4a4a4a; line-height: 1.6;">
          Confirma tu correo electronico para activar tu cuenta y comenzar
          tu prueba gratuita de 14 dias.
        </p>
        <a href="${verifyUrl}"
           style="display: inline-block; background: #2563eb; color: #fff;
                  padding: 12px 24px; border-radius: 6px; text-decoration: none;
                  font-weight: 600; margin: 16px 0;">
          Confirmar correo
        </a>
        <p style="color: #888; font-size: 13px; margin-top: 24px;">
          Si no creaste esta cuenta, ignora este mensaje.
        </p>
      </div>
    `,
  });

  if (error) {
    console.error("[email-verification] Send failed:", error);
    return false;
  }
  return true;
}

export async function sendPasswordResetEmail(
  email: string,
  token: string
): Promise<boolean> {
  const resetUrl = `${process.env.NEXTAUTH_URL}/auth/reset-password?token=${token}`;
  const client = getResend();

  if (!client) {
    if (process.env.NODE_ENV !== "production") {
      console.log(`[password-reset] URL for ${email}: ${resetUrl}`);
    }
    return true;
  }

  const { error } = await client.emails.send({
    from: FROM_EMAIL,
    to: email,
    subject: "Restablecer contraseña — Neonomos",
    html: `
      <div style="font-family: sans-serif; max-width: 480px; margin: 0 auto; padding: 32px 16px;">
        <h2 style="color: #1a1a1a;">Restablecer contraseña</h2>
        <p style="color: #4a4a4a; line-height: 1.6;">
          Recibimos una solicitud para restablecer la contraseña de tu cuenta.
          Este enlace expira en 1 hora.
        </p>
        <a href="${resetUrl}"
           style="display: inline-block; background: #2563eb; color: #fff;
                  padding: 12px 24px; border-radius: 6px; text-decoration: none;
                  font-weight: 600; margin: 16px 0;">
          Restablecer contraseña
        </a>
        <p style="color: #888; font-size: 13px; margin-top: 24px;">
          Si no solicitaste esto, ignora este mensaje.
        </p>
      </div>
    `,
  });

  if (error) {
    console.error("[password-reset] Send failed:", error);
    return false;
  }
  return true;
}

export interface ReformChange {
  codeName: string;
  articleNum: string;
  changeType: string;
}

export async function sendReformAlertEmail(
  email: string,
  changes: ReformChange[]
): Promise<boolean> {
  const client = getResend();
  const appUrl = process.env.NEXTAUTH_URL || "https://neonomos.com";

  if (!client) {
    if (process.env.NODE_ENV !== "production") {
      console.log(
        `[reform-alert] Would send ${changes.length} changes to ${email}`
      );
    }
    return true;
  }

  const changeLabels: Record<string, string> = {
    added: "Nuevo",
    modified: "Modificado",
    removed: "Eliminado",
  };

  // Group changes by code
  const grouped = new Map<string, ReformChange[]>();
  for (const change of changes) {
    const list = grouped.get(change.codeName) || [];
    list.push(change);
    grouped.set(change.codeName, list);
  }

  const changesHtml = Array.from(grouped.entries())
    .map(
      ([codeName, items]) => `
      <div style="margin-bottom: 16px;">
        <p style="font-weight: 600; color: #1a1a1a; margin: 0 0 8px 0;">${codeName}</p>
        ${items
          .map(
            (c) =>
              `<p style="margin: 4px 0 4px 16px; color: #4a4a4a; font-size: 14px;">
                <span style="display: inline-block; background: #e0e7ff; color: #3730a3; padding: 1px 6px; border-radius: 4px; font-size: 11px; margin-right: 6px;">${changeLabels[c.changeType] || c.changeType}</span>
                Art. ${c.articleNum}
              </p>`
          )
          .join("")}
      </div>`
    )
    .join("");

  const { error } = await client.emails.send({
    from: FROM_EMAIL,
    to: email,
    subject: `Neonomos — ${changes.length} cambio${changes.length === 1 ? "" : "s"} detectado${changes.length === 1 ? "" : "s"} en leyes que sigues`,
    html: `
      <div style="font-family: sans-serif; max-width: 480px; margin: 0 auto; padding: 32px 16px;">
        <h2 style="color: #1a1a1a;">Cambios en legislacion</h2>
        <p style="color: #4a4a4a; line-height: 1.6;">
          Detectamos ${changes.length} cambio${changes.length === 1 ? "" : "s"} en leyes que sigues:
        </p>
        ${changesHtml}
        <a href="${appUrl}/app"
           style="display: inline-block; background: #2563eb; color: #fff;
                  padding: 12px 24px; border-radius: 6px; text-decoration: none;
                  font-weight: 600; margin: 16px 0;">
          Ver en Neonomos
        </a>
        <p style="color: #888; font-size: 13px; margin-top: 24px;">
          Puedes desactivar estas alertas en tu configuracion de cuenta.
        </p>
      </div>
    `,
  });

  if (error) {
    console.error("[reform-alert] Send failed:", error);
    return false;
  }
  return true;
}
