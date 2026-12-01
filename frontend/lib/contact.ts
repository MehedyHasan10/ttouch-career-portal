// Contact details shown on the Contact Us page.

export const GENERAL_CONTACT = {
  phone: "01922228785",
  whatsapp: "01922228785",
  email: "ttouch.clothing@gmail.com",
};

export const EXAM_CONTACT = {
  name: "Md. Mehedy Hasan Siam",
  phone: "01793179626",
  whatsapp: "01793179626",
};

/** Bangladeshi numbers in international form for tel: and WhatsApp links. */
const international = (local: string) => `880${local.replace(/\D/g, "").replace(/^0/, "")}`;
export const telLink = (local: string) => `tel:+${international(local)}`;
export const whatsappLink = (local: string) => `https://wa.me/${international(local)}`;
