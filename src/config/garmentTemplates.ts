export type GarmentType =
  | "blouse"
  | "kurta"
  | "frock"
  | "shirt"
  | "pant"
  | "lehenga"
  | "top"
  | "half_saree"
  | "jacket"
  | "churidar"
  | "saree";

export type BodyZone =
  | "length"
  | "shoulder"
  | "chest"
  | "waist"
  | "hip"
  | "sleeve"
  | "neck_front"
  | "neck_back"
  | "armhole"
  | "dot_point"
  | "slit"
  | "bottom";

export interface MeasurementFieldDef {
  key: string;
  zone: BodyZone;
  labelEn: string;
  labelTe: string;
  additional?: boolean;
}

export interface GarmentTemplate {
  type: GarmentType;
  labelEn: string;
  labelTe: string;
  defaultTargets: ("women" | "men" | "kids")[];
  fields: MeasurementFieldDef[];
}

export const GARMENT_TYPES: GarmentType[] = [
  "blouse",
  "kurta",
  "frock",
  "shirt",
  "pant",
  "lehenga",
  "top",
  "half_saree",
  "jacket",
  "churidar",
  "saree",
];

const FIELD_CATALOG: Record<string, Omit<MeasurementFieldDef, "key" | "additional">> = {
  shoulder: { zone: "shoulder", labelEn: "Shoulder", labelTe: "షోల్డర్ / భుజం" },
  collar: { zone: "neck_front", labelEn: "Collar", labelTe: "కాలర్" },
  front_neck: { zone: "neck_front", labelEn: "Front Neck", labelTe: "ఫ్రంట్ నెక్ / ముందు మెడ" },
  back_neck: { zone: "neck_back", labelEn: "Back Neck", labelTe: "బ్యాక్ నెక్ / వెనుక మెడ" },
  blouse_length: { zone: "length", labelEn: "Blouse Length", labelTe: "బ్లౌజ్ పొడవు" },
  hand_length: { zone: "sleeve", labelEn: "Hand Length", labelTe: "చేతి పొడవు" },
  arm_hole: { zone: "armhole", labelEn: "Arm Hole", labelTe: "ఆర్మ్ హోల్ / చంక" },
  hand_loose: { zone: "sleeve", labelEn: "Hand Loose", labelTe: "చేతి లూజ్" },
  chest_loose: { zone: "chest", labelEn: "Chest Loose", labelTe: "ఛాతీ లూజ్" },
  waist_loose: { zone: "waist", labelEn: "Waist Loose", labelTe: "నడుము లూజ్" },
  upper_bust: { zone: "chest", labelEn: "Upper Bust", labelTe: "అప్పర్ బస్ట్" },
  apex_point: { zone: "dot_point", labelEn: "Apex Point", labelTe: "అపెక్స్ పాయింట్" },
  point_to_point: { zone: "dot_point", labelEn: "Point to Point", labelTe: "పాయింట్ టు పాయింట్" },
  shoulder_to_waist: { zone: "length", labelEn: "Shoulder to Waist", labelTe: "భుజం నుండి నడుము" },
  deep_neck_adjustment: { zone: "neck_back", labelEn: "Deep Neck Adjustment", labelTe: "డీప్ నెక్ అడ్జస్ట్‌మెంట్" },
  bust: { zone: "chest", labelEn: "Bust", labelTe: "బస్ట్ / ఛాతీ" },
  hip: { zone: "hip", labelEn: "Hip", labelTe: "హిప్" },
  length: { zone: "length", labelEn: "Length", labelTe: "పొడవు" },
  slit_length: { zone: "slit", labelEn: "Slit Length", labelTe: "స్లిట్ పొడవు" },
  bottom_width: { zone: "bottom", labelEn: "Bottom Width", labelTe: "కింది వెడల్పు" },
  cross_back: { zone: "shoulder", labelEn: "Cross Back", labelTe: "క్రాస్ బ్యాక్" },
  shoulder_to_hip: { zone: "length", labelEn: "Shoulder to Hip", labelTe: "భుజం నుండి హిప్" },
  cuff_size: { zone: "sleeve", labelEn: "Cuff Size", labelTe: "కఫ్ సైజ్" },
  thigh: { zone: "hip", labelEn: "Thigh", labelTe: "తొడ లూజ్" },
  inseam: { zone: "bottom", labelEn: "Inseam", labelTe: "ఇన్‌సీమ్" },
  leg_opening: { zone: "bottom", labelEn: "Leg Opening", labelTe: "కాలు ఓపెనింగ్" },
  seat_fork: { zone: "hip", labelEn: "Seat / Fork", labelTe: "సీట్ / ఫోర్క్" },
  knee: { zone: "bottom", labelEn: "Knee", labelTe: "మోకాలు" },
  ankle_around: { zone: "bottom", labelEn: "Ankle Around", labelTe: "చీలమండ చుట్టుకొలత" },
  flare_width: { zone: "bottom", labelEn: "Flare Width", labelTe: "ఫ్లేర్ వెడల్పు" },
  waist_band: { zone: "waist", labelEn: "Waist Band", labelTe: "నడుము పట్టీ" },
  front_slit: { zone: "slit", labelEn: "Front Slit", labelTe: "ముందు కట్ (స్లిట్)" },
  ghera: { zone: "bottom", labelEn: "Ghera (Bottom Circumference)", labelTe: "ఘేరా (కింది చుట్టుకొలత)" },
  heel_height: { zone: "bottom", labelEn: "Heel Height", labelTe: "హీల్ ఎత్తు" },
  choli_length: { zone: "length", labelEn: "Choli Length", labelTe: "చోలీ పొడవు" },
  langa_length: { zone: "bottom", labelEn: "Langa Length", labelTe: "లంగా పొడవు" },
  calf: { zone: "bottom", labelEn: "Calf", labelTe: "పిక్క లూజ్" },
  extra_gathering: { zone: "bottom", labelEn: "Extra Gathering", labelTe: "అదనపు కుచ్చులు (చూడీ)" },
  width: { zone: "hip", labelEn: "Width", labelTe: "వెడల్పు" },
};

function makeFields(
  keys: string[],
  additional = false
): MeasurementFieldDef[] {
  return keys.map((key) => {
    const meta = FIELD_CATALOG[key] ?? {
      zone: "length" as BodyZone,
      labelEn: key.replace(/_/g, " "),
      labelTe: key.replace(/_/g, " "),
    };
    return { key, ...meta, additional };
  });
}

export const GARMENT_TEMPLATES: Record<GarmentType, GarmentTemplate> = {
  blouse: {
    type: "blouse",
    labelEn: "Blouse",
    labelTe: "బ్లౌజ్",
    defaultTargets: ["women", "kids"],
    fields: [
      ...makeFields([
        "shoulder",
        "collar",
        "front_neck",
        "back_neck",
        "blouse_length",
        "hand_length",
        "arm_hole",
        "hand_loose",
        "chest_loose",
        "waist_loose",
      ]),
      ...makeFields(
        [
          "upper_bust",
          "apex_point",
          "point_to_point",
          "shoulder_to_waist",
          "deep_neck_adjustment",
        ],
        true
      ),
    ],
  },
  kurta: {
    type: "kurta",
    labelEn: "Kurta",
    labelTe: "కుర్తా",
    defaultTargets: ["women", "men", "kids"],
    fields: makeFields([
      "shoulder",
      "bust",
      "waist_loose",
      "hip",
      "length",
      "hand_length",
      "hand_loose",
      "arm_hole",
      "front_neck",
      "back_neck",
      "slit_length",
      "bottom_width",
      "cross_back",
      "shoulder_to_waist",
      "shoulder_to_hip",
      "cuff_size",
    ]),
  },
  frock: {
    type: "frock",
    labelEn: "Frock",
    labelTe: "ఫ్రాక్",
    defaultTargets: ["women", "kids"],
    fields: makeFields([
      "shoulder",
      "bust",
      "waist_loose",
      "hip",
      "length",
      "hand_length",
      "hand_loose",
      "arm_hole",
      "front_neck",
      "back_neck",
      "apex_point",
      "point_to_point",
      "cross_back",
      "shoulder_to_waist",
    ]),
  },
  shirt: {
    type: "shirt",
    labelEn: "Shirt",
    labelTe: "షర్ట్",
    defaultTargets: ["men", "kids", "women"],
    fields: makeFields([
      "shoulder",
      "bust",
      "waist_loose",
      "length",
      "hand_length",
      "hand_loose",
      "arm_hole",
      "collar",
    ]),
  },
  pant: {
    type: "pant",
    labelEn: "Pant",
    labelTe: "ప్యాంట్",
    defaultTargets: ["men", "women", "kids"],
    fields: makeFields([
      "waist_loose",
      "hip",
      "thigh",
      "inseam",
      "length",
      "bottom_width",
      "leg_opening",
      "seat_fork",
      "knee",
      "ankle_around",
    ]),
  },
  lehenga: {
    type: "lehenga",
    labelEn: "Lehenga",
    labelTe: "లెహంగా",
    defaultTargets: ["women", "kids"],
    fields: makeFields([
      "waist_loose",
      "hip",
      "length",
      "flare_width",
      "waist_band",
      "front_slit",
      "ghera",
      "heel_height",
    ]),
  },
  top: {
    type: "top",
    labelEn: "Top",
    labelTe: "టాప్",
    defaultTargets: ["women", "kids"],
    fields: makeFields([
      "shoulder",
      "bust",
      "waist_loose",
      "length",
      "hand_length",
      "hand_loose",
      "arm_hole",
      "front_neck",
      "back_neck",
    ]),
  },
  half_saree: {
    type: "half_saree",
    labelEn: "Half Saree",
    labelTe: "హాఫ్ సారీ / లంగా ఓణీ",
    defaultTargets: ["women", "kids"],
    fields: makeFields([
      "bust",
      "shoulder",
      "waist_loose",
      "hip",
      "choli_length",
      "langa_length",
      "flare_width",
      "hand_length",
      "hand_loose",
      "arm_hole",
      "front_neck",
      "back_neck",
      "ghera",
      "heel_height",
    ]),
  },
  jacket: {
    type: "jacket",
    labelEn: "Jacket",
    labelTe: "జాకెట్",
    defaultTargets: ["women", "men", "kids"],
    fields: makeFields([
      "bust",
      "shoulder",
      "waist_loose",
      "length",
      "hand_length",
      "hand_loose",
      "arm_hole",
      "front_neck",
      "cross_back",
      "cuff_size",
    ]),
  },
  churidar: {
    type: "churidar",
    labelEn: "Churidar",
    labelTe: "చూడీదార్",
    defaultTargets: ["women", "kids"],
    fields: makeFields([
      "waist_loose",
      "hip",
      "seat_fork",
      "thigh",
      "knee",
      "calf",
      "ankle_around",
      "inseam",
      "length",
      "extra_gathering",
    ]),
  },
  saree: {
    type: "saree",
    labelEn: "Saree",
    labelTe: "చీర",
    defaultTargets: ["women"],
    fields: makeFields(["length", "width"]),
  },
};

export function getGarmentLabel(
  garmentType: string,
  lang: "en" | "te"
): string {
  const tpl = GARMENT_TEMPLATES[garmentType as GarmentType];
  if (tpl) return lang === "te" ? tpl.labelTe : tpl.labelEn;
  if (garmentType === "salwar") return lang === "te" ? "చూడీదార్ / సల్వార్" : "Salwar";
  return garmentType.replace(/_/g, " ");
}

export function getMeasurementLabel(
  garmentType: string,
  key: string,
  lang: "en" | "te"
): string {
  const tpl = GARMENT_TEMPLATES[garmentType as GarmentType];
  const found = tpl?.fields.find((f) => f.key === key);
  if (found) {
    return lang === "te" ? found.labelTe : found.labelEn;
  }
  const cat = FIELD_CATALOG[key];
  if (cat) {
    return lang === "te" ? cat.labelTe : cat.labelEn;
  }
  return key.replace(/_/g, " ");
}
