import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Aviso de Privacidad — Neonomos",
  description:
    "Aviso de privacidad de Neonomos. Conoce cómo manejamos y protegemos tus datos personales.",
  alternates: { canonical: "/privacidad" },
};

export default function PrivacidadPage() {
  return (
    <div className="mx-auto max-w-3xl px-6 py-12">
      <h1 className="mb-6 text-3xl font-bold">Aviso de Privacidad</h1>
      <div className="prose prose-neutral dark:prose-invert space-y-4 text-muted-foreground">
        <p>
          <strong>Neonomos</strong> se compromete a proteger la privacidad de
          sus usuarios. Este aviso describe cómo recopilamos, usamos y protegemos
          su información personal.
        </p>
        <h2 className="text-xl font-semibold text-foreground">
          Información que recopilamos
        </h2>
        <ul className="list-disc pl-6 space-y-1">
          <li>Correo electrónico y contraseña para autenticación</li>
          <li>Datos de uso del servicio (búsquedas, artículos consultados)</li>
          <li>Información de pago procesada por Stripe</li>
        </ul>
        <h2 className="text-xl font-semibold text-foreground">
          Uso de la información
        </h2>
        <p>
          Utilizamos su información exclusivamente para proporcionar y mejorar
          nuestro servicio de navegación normativa. No compartimos su información
          con terceros salvo lo necesario para procesar pagos.
        </p>
        <h2 className="text-xl font-semibold text-foreground">
          Derechos ARCO
        </h2>
        <p>
          Conforme a la Ley Federal de Protección de Datos Personales en Posesión
          de los Particulares, usted tiene derecho a Acceder, Rectificar, Cancelar
          u Oponerse al tratamiento de sus datos personales. Para ejercer estos
          derechos, contacte a soporte@neonomos.com.
        </p>
        <h2 className="text-xl font-semibold text-foreground">Contacto</h2>
        <p>
          Para dudas sobre este aviso, escriba a{" "}
          <strong>soporte@neonomos.com</strong>.
        </p>
      </div>
    </div>
  );
}
