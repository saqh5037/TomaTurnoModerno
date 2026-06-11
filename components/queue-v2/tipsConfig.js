/**
 * Patient guidance slides for the TV idle carousel.
 *
 * HOW TO EDIT (no coding required):
 *  - To change a text: edit `title` (short, large type) or `body` (max ~2 lines).
 *  - To add a slide: copy one entry, give it a unique `id`, drop a 16:9 image
 *    in /public/queue-v2/tips/ and point `image` to it.
 *  - To remove or reorder: delete/move entries — display order = array order.
 *
 * NOTE: texts below are an AI-drafted starting set. INER medical staff must
 * validate them before production use.
 */
export const TIPS = [
  {
    id: "espera-nombre",
    image: "/queue-v2/tips/espera-nombre.webp",
    title: "Espera tu llamado",
    body: "Atentos a la pantalla y al audio. Te llamaremos por tu nombre y cubículo.",
  },
  {
    id: "documentos",
    image: "/queue-v2/tips/documentos.webp?v=2",
    title: "Ten lista tu documentación",
    body: "Prepara tu identificación y tu orden médica para agilizar tu atención.",
  },
  {
    id: "ayuno",
    image: "/queue-v2/tips/ayuno.webp?v=2",
    title: "Ayuno de 8 horas",
    body: "Si tu estudio lo requiere, no comas ni bebas (excepto agua) las 8 horas previas.",
  },
  {
    id: "hidratacion",
    image: "/queue-v2/tips/hidratacion.webp?v=2",
    title: "Mantente hidratado",
    body: "Toma agua simple antes de tu toma de muestra. Facilita la extracción.",
  },
  {
    id: "brazo",
    image: "/queue-v2/tips/brazo.webp",
    title: "Brazo descubierto",
    body: "Usa ropa holgada o de manga corta para facilitar la toma de muestra.",
  },
  {
    id: "medicamentos",
    image: "/queue-v2/tips/medicamentos.webp",
    title: "Informa tus medicamentos",
    body: "Avisa al personal si tomas algún medicamento o anticoagulante.",
  },
  {
    id: "mascarilla",
    image: "/queue-v2/tips/mascarilla.webp",
    title: "Usa cubrebocas",
    body: "Mantén tu cubrebocas puesto durante toda tu estancia. Protégete y protege.",
  },
  {
    id: "acompanante",
    image: "/queue-v2/tips/acompanante.webp",
    title: "Movilidad reducida",
    body: "Si necesitas apoyo, acude con un acompañante. Personal del INER puede ayudarte.",
  },
];
