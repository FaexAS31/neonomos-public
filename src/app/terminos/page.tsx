import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Términos de Servicio — Neonomos",
  description:
    "Términos y condiciones de uso de la plataforma Neonomos.",
  alternates: { canonical: "/terminos" },
};

export default function TerminosPage() {
  return (
    <div className="mx-auto max-w-3xl px-6 py-12">
      <h1 className="mb-6 text-3xl font-bold">Términos de Servicio</h1>
      <div className="prose prose-neutral dark:prose-invert space-y-4 text-muted-foreground">
        <p>
          Al utilizar <strong>Neonomos</strong>, usted acepta los siguientes
          términos y condiciones.
        </p>
        <h2 className="text-xl font-semibold text-foreground">
          1. Descripción del servicio
        </h2>
        <p>
          Neonomos es una plataforma de navegación normativa versionada que
          permite consultar, buscar y explorar la legislación de Baja
          California mediante inteligencia artificial.
        </p>
        <h2 className="text-xl font-semibold text-foreground">
          2. Periodo de prueba
        </h2>
        <p>
          Los nuevos usuarios tienen acceso a un periodo de prueba gratuito de 14
          días. Al finalizar el periodo, se requiere una suscripción activa para
          continuar usando el servicio.
        </p>
        <h2 className="text-xl font-semibold text-foreground">
          3. Suscripción y pagos
        </h2>
        <p>
          La suscripción tiene un costo de $300 MXN/mes, procesado de forma
          segura a través de Stripe. Puede cancelar en cualquier momento desde su
          cuenta.
        </p>
        <h2 className="text-xl font-semibold text-foreground">
          4. Uso permitido
        </h2>
        <p>
          El servicio es para uso personal y profesional del suscriptor. Queda
          prohibida la redistribución automatizada del contenido.
        </p>
        <h2 className="text-xl font-semibold text-foreground">
          5. Limitación de responsabilidad
        </h2>
        <p>
          Neonomos proporciona información con fines de referencia. No
          sustituye el asesoramiento legal profesional. No nos hacemos
          responsables por decisiones basadas exclusivamente en la información
          del servicio.
        </p>
        <h2 className="text-xl font-semibold text-foreground">
          6. Modificaciones
        </h2>
        <p>
          Nos reservamos el derecho de modificar estos términos. Los cambios
          serán notificados por correo electrónico.
        </p>
        <h2 className="text-xl font-semibold text-foreground">Contacto</h2>
        <p>
          Para dudas sobre estos términos, escriba a{" "}
          <strong>soporte@neonomos.com</strong>.
        </p>
      </div>
    </div>
  );
}
