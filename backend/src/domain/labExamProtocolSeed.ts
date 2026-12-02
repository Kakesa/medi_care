import { surgicalNameKey } from './surgicalSeed.js';

export type LabResultType = 'numeric' | 'text' | 'qualitative' | 'choice';

export type LabReferenceSeed = {
  sex?: 'all' | 'M' | 'F';
  ageMin?: number;
  ageMax?: number;
  min?: number;
  max?: number;
  expected?: string;
  label?: string;
};

export type LabParameterSeed = {
  key: string;
  name: string;
  resultType?: LabResultType;
  unit?: string;
  choices?: string[];
  expectedResult?: string;
  method?: string;
  references?: LabReferenceSeed[];
};

export type LabProtocolSeed = {
  examName: string;
  category: string;
  aliases?: string[];
  description?: string;
  parameters: LabParameterSeed[];
};

const numeric = (
  key: string,
  name: string,
  unit: string,
  references: LabReferenceSeed[] = [],
): LabParameterSeed => ({
  key,
  name,
  resultType: 'numeric',
  unit,
  references,
});

const qualitative = (
  key: string,
  name: string,
  expectedResult = '',
  choices: string[] = ['Négatif', 'Positif'],
): LabParameterSeed => ({
  key,
  name,
  resultType: 'qualitative',
  expectedResult,
  choices,
  references: expectedResult ? [{ expected: expectedResult, label: 'Attendu' }] : [],
});

const text = (key: string, name: string, unit = ''): LabParameterSeed => ({
  key,
  name,
  resultType: 'text',
  unit,
});

/** Valeurs générales configurables — à valider par le laboratoire. */
export const LAB_PROTOCOL_SEED: LabProtocolSeed[] = [
  {
    examName: 'Hémogramme complet',
    category: 'Hématologie',
    aliases: ['NFS', 'Hémogramme'],
    description: 'Numération formule sanguine.',
    parameters: [
      numeric('hb', 'Hémoglobine', 'g/dL', [
        { sex: 'M', min: 13, max: 17, label: 'Homme adulte' },
        { sex: 'F', min: 12, max: 15, label: 'Femme adulte' },
      ]),
      numeric('hct', 'Hématocrite', '%', [
        { sex: 'M', min: 40, max: 50, label: 'Homme adulte' },
        { sex: 'F', min: 36, max: 46, label: 'Femme adulte' },
      ]),
      numeric('gb', 'Globules blancs', '×10⁹/L', [{ sex: 'all', min: 4, max: 10 }]),
      numeric('gr', 'Globules rouges', '×10¹²/L', [
        { sex: 'M', min: 4.5, max: 5.5, label: 'Homme adulte' },
        { sex: 'F', min: 3.8, max: 5.0, label: 'Femme adulte' },
      ]),
      numeric('plt', 'Plaquettes', '×10⁹/L', [{ sex: 'all', min: 150, max: 400 }]),
      numeric('vgm', 'VGM', 'fL', []),
    ],
  },
  {
    examName: 'Hémoglobine',
    category: 'Hématologie',
    aliases: ['Hb'],
    parameters: [
      numeric('hb', 'Hémoglobine', 'g/dL', [
        { sex: 'M', min: 13, max: 17, label: 'Homme adulte' },
        { sex: 'F', min: 12, max: 15, label: 'Femme adulte' },
      ]),
    ],
  },
  {
    examName: 'Hématocrite',
    category: 'Hématologie',
    aliases: ['Hct'],
    parameters: [
      numeric('hct', 'Hématocrite', '%', [
        { sex: 'M', min: 40, max: 50, label: 'Homme adulte' },
        { sex: 'F', min: 36, max: 46, label: 'Femme adulte' },
      ]),
    ],
  },
  {
    examName: 'Globules blancs',
    category: 'Hématologie',
    aliases: ['GB', 'Leucocytes'],
    parameters: [numeric('gb', 'Globules blancs', '×10⁹/L', [{ sex: 'all', min: 4, max: 10 }])],
  },
  {
    examName: 'Globules rouges',
    category: 'Hématologie',
    aliases: ['GR', 'Érythrocytes'],
    parameters: [
      numeric('gr', 'Globules rouges', '×10¹²/L', [
        { sex: 'M', min: 4.5, max: 5.5, label: 'Homme adulte' },
        { sex: 'F', min: 3.8, max: 5.0, label: 'Femme adulte' },
      ]),
    ],
  },
  {
    examName: 'Plaquettes',
    category: 'Hématologie',
    parameters: [numeric('plt', 'Plaquettes', '×10⁹/L', [{ sex: 'all', min: 150, max: 400 }])],
  },
  {
    examName: 'Vitesse de sédimentation',
    category: 'Hématologie',
    aliases: ['VS'],
    parameters: [numeric('vs', 'Vitesse de sédimentation', 'mm/h', [])],
  },
  {
    examName: 'Réticulocytes',
    category: 'Hématologie',
    parameters: [numeric('retic', 'Réticulocytes', '%', [])],
  },
  {
    examName: 'Électrophorèse de l’hémoglobine',
    category: 'Hématologie',
    parameters: [text('electro_hb', 'Électrophorèse de l’hémoglobine')],
  },
  {
    examName: 'TCA',
    category: 'Hématologie',
    parameters: [numeric('tca', 'TCA', 'sec', [])],
  },
  {
    examName: 'D-dimère',
    category: 'Hématologie',
    aliases: ['D-Dimères', 'D-Dimère', 'D-dimères'],
    parameters: [numeric('ddimer', 'D-Dimères', 'ng/mL', [{ sex: 'all', max: 500, label: 'FEU adulte' }])],
  },
  {
    examName: 'PTT',
    category: 'Hématologie',
    parameters: [numeric('ptt', 'PTT', 'sec', [])],
  },
  {
    examName: 'Fibrinogène',
    category: 'Hématologie',
    parameters: [numeric('fib', 'Fibrinogène', 'g/L', [])],
  },
  {
    examName: 'Goutte épaisse',
    category: 'Parasitologie',
    aliases: ['GE'],
    parameters: [qualitative('ge', 'Goutte épaisse', 'Négatif')],
  },
  {
    examName: 'Goutte fraîche',
    category: 'Parasitologie',
    aliases: ['GI', 'Goutte immédiate'],
    parameters: [qualitative('gi', 'Goutte fraîche', 'Négatif')],
  },
  {
    examName: 'Selles directes',
    category: 'Parasitologie',
    parameters: [qualitative('selles_direct', 'Selles directes', 'Négatif')],
  },
  {
    examName: 'Selles après concentration',
    category: 'Parasitologie',
    parameters: [qualitative('selles_conc', 'Selles après concentration', 'Négatif')],
  },
  {
    examName: 'Sang occulte',
    category: 'Parasitologie',
    parameters: [qualitative('sang_occulte', 'Sang occulte', 'Négatif')],
  },
  {
    examName: 'Sédiment urinaire',
    category: 'Parasitologie',
    parameters: [text('sediment', 'Sédiment urinaire')],
  },
  {
    examName: 'Glucose urinaire',
    category: 'Urine complète',
    aliases: ['Glucose'],
    parameters: [qualitative('glu_u', 'Glucose', 'Négatif')],
  },
  {
    examName: 'Protéines urinaires',
    category: 'Urine complète',
    aliases: ['Protéines'],
    parameters: [qualitative('prot_u', 'Protéines', 'Négatif')],
  },
  {
    examName: 'Nitrites urinaires',
    category: 'Urine complète',
    aliases: ['Nitrites'],
    parameters: [qualitative('nit_u', 'Nitrites', 'Négatif')],
  },
  {
    examName: 'Sang urinaire',
    category: 'Urine complète',
    aliases: ['Sang'],
    parameters: [qualitative('sang_u', 'Sang', 'Négatif')],
  },
  {
    examName: 'Densité urinaire',
    category: 'Urine complète',
    aliases: ['Densité'],
    parameters: [numeric('densite', 'Densité', '', [])],
  },
  {
    examName: 'pH urinaire',
    category: 'Urine complète',
    aliases: ['pH'],
    parameters: [numeric('ph', 'pH', '', [])],
  },
  {
    examName: 'Bilirubine urinaire',
    category: 'Urine complète',
    parameters: [qualitative('bili_u', 'Bilirubine urinaire', 'Négatif')],
  },
  {
    examName: 'Urobilinogène urinaire',
    category: 'Urine complète',
    aliases: ['Urobilinogène'],
    parameters: [qualitative('uro_u', 'Urobilinogène', 'Négatif')],
  },
  {
    examName: 'Leucocytes urinaires',
    category: 'Urine complète',
    aliases: ['Leucocytes'],
    parameters: [qualitative('leu_u', 'Leucocytes', 'Négatif')],
  },
  {
    examName: 'Glycémie',
    category: 'Biochimie',
    parameters: [numeric('glycemie', 'Glycémie', 'g/L', [{ sex: 'all', min: 0.7, max: 1.1 }])],
  },
  {
    examName: 'Hyperglycémie provoquée',
    category: 'Biochimie',
    parameters: [numeric('hgpo', 'Hyperglycémie provoquée', 'g/L', [])],
  },
  {
    examName: 'Hémoglobine glyquée',
    category: 'Biochimie',
    aliases: ['Hb glyquée', 'HbA1c'],
    parameters: [numeric('hba1c', 'Hb glyquée', '%', [])],
  },
  {
    examName: 'Urée',
    category: 'Biochimie',
    parameters: [numeric('uree', 'Urée', 'g/L', [{ sex: 'all', min: 0.15, max: 0.45 }])],
  },
  {
    examName: 'Créatinine',
    category: 'Biochimie',
    parameters: [
      numeric('creat', 'Créatinine', 'mg/L', [
        { sex: 'M', min: 6, max: 12, label: 'Homme adulte' },
        { sex: 'F', min: 5, max: 10, label: 'Femme adulte' },
      ]),
    ],
  },
  {
    examName: 'Acide urique',
    category: 'Biochimie',
    parameters: [
      numeric('uric', 'Acide urique', 'mg/L', [
        { sex: 'M', min: 35, max: 70, label: 'Homme adulte' },
        { sex: 'F', min: 25, max: 60, label: 'Femme adulte' },
      ]),
    ],
  },
  {
    examName: 'Cholestérol total',
    category: 'Biochimie',
    aliases: ['Cholestérol'],
    parameters: [numeric('chol', 'Cholestérol total', 'g/L', [{ sex: 'all', max: 2.0 }])],
  },
  {
    examName: 'Cholestérol libre',
    category: 'Biochimie',
    parameters: [numeric('chol_libre', 'Cholestérol libre', 'g/L', [])],
  },
  {
    examName: 'Cholestérol estérifié',
    category: 'Biochimie',
    parameters: [numeric('chol_est', 'Cholestérol estérifié', 'g/L', [])],
  },
  {
    examName: 'Lipides totaux',
    category: 'Biochimie',
    parameters: [numeric('lipides', 'Lipides totaux', 'g/L', [])],
  },
  {
    examName: 'Triglycérides',
    category: 'Biochimie',
    parameters: [numeric('tg', 'Triglycérides', 'g/L', [{ sex: 'all', max: 1.5 }])],
  },
  {
    examName: 'Bilirubine totale',
    category: 'Biochimie',
    aliases: ['Bilirubine'],
    parameters: [numeric('bili_t', 'Bilirubine totale', 'mg/L', [{ sex: 'all', max: 10 }])],
  },
  {
    examName: 'Bilirubine directe',
    category: 'Biochimie',
    parameters: [numeric('bili_d', 'Bilirubine directe', 'mg/L', [])],
  },
  {
    examName: 'Bilirubine indirecte',
    category: 'Biochimie',
    parameters: [numeric('bili_i', 'Bilirubine indirecte', 'mg/L', [])],
  },
  {
    examName: 'SGOT',
    category: 'Biochimie',
    aliases: ['SGOT / AST', 'AST', 'ASAT'],
    parameters: [numeric('ast', 'SGOT / AST', 'U/L', [{ sex: 'all', max: 40 }])],
  },
  {
    examName: 'SGPT',
    category: 'Biochimie',
    aliases: ['SGPT / ALT', 'ALT', 'ALAT'],
    parameters: [numeric('alt', 'SGPT / ALT', 'U/L', [{ sex: 'all', max: 40 }])],
  },
  {
    examName: 'HDL',
    category: 'Biochimie',
    parameters: [numeric('hdl', 'HDL', 'g/L', [])],
  },
  {
    examName: 'LDL',
    category: 'Biochimie',
    parameters: [numeric('ldl', 'LDL', 'g/L', [])],
  },
  {
    examName: 'Amylase',
    category: 'Biochimie',
    parameters: [numeric('amylase', 'Amylase', 'U/L', [])],
  },
  {
    examName: 'Protéines totales',
    category: 'Biochimie',
    aliases: ['Protéine totale'],
    parameters: [numeric('prot', 'Protéines totales', 'g/L', [{ sex: 'all', min: 60, max: 80 }])],
  },
  {
    examName: 'Créatine kinase',
    category: 'Biochimie',
    parameters: [numeric('ck', 'Créatine kinase', 'U/L', [])],
  },
  {
    examName: 'Phosphatase alcaline',
    category: 'Biochimie',
    parameters: [numeric('pal', 'Phosphatase alcaline', 'U/L', [])],
  },
  {
    examName: 'Phosphatase acide totale',
    category: 'Biochimie',
    parameters: [numeric('pac', 'Phosphatase acide totale', 'U/L', [])],
  },
  {
    examName: 'Réserve alcaline',
    category: 'Biochimie',
    parameters: [numeric('ra', 'Réserve alcaline', 'mmol/L', [])],
  },
  {
    examName: 'Peptide C',
    category: 'Biochimie',
    parameters: [numeric('peptide_c', 'Peptide C', 'ng/mL', [])],
  },
  {
    examName: 'Albumine',
    category: 'Biochimie',
    parameters: [numeric('albumine', 'Albumine', 'g/L', [{ sex: 'all', min: 35, max: 50 }])],
  },
  {
    examName: 'Clairance de l’urée',
    category: 'Biochimie',
    parameters: [numeric('cl_uree', 'Clairance de l’urée', 'mL/min', [])],
  },
  {
    examName: 'Clairance de la créatinine',
    category: 'Biochimie',
    parameters: [numeric('cl_creat', 'Clairance de la créatinine', 'mL/min', [])],
  },
  {
    examName: 'Urines de 24 heures',
    category: 'Biochimie',
    aliases: ['Urine de 24 heures'],
    parameters: [text('u24', 'Urines de 24 heures')],
  },
  {
    examName: 'Chlorure',
    category: 'Ionogramme',
    parameters: [numeric('cl', 'Chlorure', 'mmol/L', [{ sex: 'all', min: 98, max: 107 }])],
  },
  {
    examName: 'Sodium',
    category: 'Ionogramme',
    parameters: [numeric('na', 'Sodium', 'mmol/L', [{ sex: 'all', min: 135, max: 145 }])],
  },
  {
    examName: 'Potassium',
    category: 'Ionogramme',
    parameters: [numeric('k', 'Potassium', 'mmol/L', [{ sex: 'all', min: 3.5, max: 5.0 }])],
  },
  {
    examName: 'Calcium',
    category: 'Ionogramme',
    parameters: [numeric('ca', 'Calcium', 'mmol/L', [{ sex: 'all', min: 2.2, max: 2.6 }])],
  },
  {
    examName: 'Magnésium',
    category: 'Ionogramme',
    parameters: [numeric('mg', 'Magnésium', 'mmol/L', [{ sex: 'all', min: 0.75, max: 0.95 }])],
  },
  {
    examName: 'Phosphore',
    category: 'Ionogramme',
    aliases: ['Phosphate'],
    parameters: [numeric('phos', 'Phosphate', 'mmol/L', [{ sex: 'all', min: 0.8, max: 1.45 }])],
  },
  {
    examName: 'CRP',
    category: 'Sérologie',
    parameters: [numeric('crp', 'CRP', 'mg/L', [{ sex: 'all', max: 5 }])],
  },
  {
    examName: 'TSH',
    category: 'Hormonologie',
    parameters: [numeric('tsh', 'TSH', 'mIU/L', [{ sex: 'all', min: 0.4, max: 4.0 }])],
  },
  {
    examName: 'Widal',
    category: 'Sérologie',
    parameters: [qualitative('widal', 'Widal')],
  },
  {
    examName: 'VDRL',
    category: 'Sérologie',
    parameters: [qualitative('vdrl', 'VDRL', 'Négatif')],
  },
  {
    examName: 'RPR',
    category: 'Sérologie',
    parameters: [qualitative('rpr', 'RPR', 'Négatif')],
  },
  {
    examName: 'ELISA',
    category: 'Sérologie',
    parameters: [qualitative('elisa', 'ELISA')],
  },
  {
    examName: 'Facteur rhumatoïde',
    category: 'Sérologie',
    parameters: [qualitative('fr', 'Facteur rhumatoïde', 'Négatif')],
  },
  {
    examName: 'Rubéole',
    category: 'Sérologie',
    parameters: [qualitative('rubeole', 'Rubéole')],
  },
  {
    examName: 'Toxoplasmose',
    category: 'Sérologie',
    parameters: [qualitative('toxo', 'Toxoplasmose')],
  },
  {
    examName: 'Helicobacter pylori',
    category: 'Sérologie',
    parameters: [qualitative('hpylori', 'Helicobacter pylori')],
  },
  {
    examName: 'Anticorps anti-schistosomiase',
    category: 'Sérologie',
    parameters: [qualitative('schisto', 'Anticorps anti-schistosomiase')],
  },
  {
    examName: 'Amibiase',
    category: 'Sérologie',
    parameters: [qualitative('amibiase', 'Amibiase')],
  },
  {
    examName: 'Groupage sanguin',
    category: 'Sérologie',
    parameters: [text('groupe', 'Groupage sanguin')],
  },
  {
    examName: 'ASLO',
    category: 'Sérologie',
    parameters: [numeric('aslo', 'ASLO', 'UI/mL', [])],
  },
  {
    examName: 'HIV rapide',
    category: 'Sérologie',
    parameters: [qualitative('hiv', 'HIV rapide', 'Négatif')],
  },
  {
    examName: 'CD4',
    category: 'Sérologie',
    parameters: [numeric('cd4', 'CD4', '/mm³', [])],
  },
  {
    examName: 'IRD-T',
    category: 'Sérologie',
    parameters: [qualitative('irdt', 'IRD-T')],
  },
  {
    examName: 'Coombs indirect',
    category: 'Immunohématologie',
    parameters: [qualitative('coombs_i', 'Coombs indirect', 'Négatif')],
  },
  {
    examName: 'Coombs direct',
    category: 'Immunohématologie',
    parameters: [qualitative('coombs_d', 'Coombs direct', 'Négatif')],
  },
  {
    examName: 'Test de grossesse',
    category: 'Hormonologie',
    parameters: [qualitative('bhcg', 'Test de grossesse')],
  },
  {
    examName: 'Œstrogène',
    category: 'Hormonologie',
    parameters: [numeric('oestro', 'Œstrogène', 'pg/mL', [])],
  },
  {
    examName: 'Progestérone',
    category: 'Hormonologie',
    parameters: [numeric('prog', 'Progestérone', 'ng/mL', [])],
  },
  {
    examName: 'T4 et T3',
    category: 'Hormonologie',
    parameters: [
      numeric('t4', 'T4', 'ng/dL', []),
      numeric('t3', 'T3', 'ng/dL', []),
    ],
  },
  {
    examName: 'ACE',
    category: 'Hormonologie',
    parameters: [numeric('ace', 'ACE', 'ng/mL', [])],
  },
  {
    examName: 'FSH',
    category: 'Hormonologie',
    parameters: [numeric('fsh', 'FSH', 'mIU/mL', [])],
  },
  {
    examName: 'Testostérone',
    category: 'Hormonologie',
    parameters: [numeric('testo', 'Testostérone', 'ng/mL', [])],
  },
  {
    examName: 'LH',
    category: 'Hormonologie',
    parameters: [numeric('lh', 'LH', 'mIU/mL', [])],
  },
  {
    examName: 'Œstradiol',
    category: 'Hormonologie',
    aliases: ['Estradiol'],
    parameters: [numeric('e2', 'Estradiol', 'pg/mL', [])],
  },
  {
    examName: 'Estrone',
    category: 'Hormonologie',
    parameters: [numeric('e1', 'Estrone', 'pg/mL', [])],
  },
  {
    examName: 'PSA total',
    category: 'Hormonologie',
    parameters: [numeric('psa_t', 'PSA total', 'ng/mL', [])],
  },
  {
    examName: 'PSA libre',
    category: 'Hormonologie',
    parameters: [numeric('psa_l', 'PSA libre', 'ng/mL', [])],
  },
  {
    examName: 'Alpha-fœtoprotéine',
    category: 'Hormonologie',
    parameters: [numeric('afp', 'Alpha-fœtoprotéine', 'ng/mL', [])],
  },
  {
    examName: 'Coloration de Gram',
    category: 'Bactériologie',
    parameters: [text('gram', 'Coloration de Gram')],
  },
  {
    examName: 'Coloration de Ziehl',
    category: 'Bactériologie',
    parameters: [qualitative('ziehl', 'Coloration de Ziehl', 'Négatif')],
  },
  {
    examName: 'Uroculture',
    category: 'Bactériologie',
    parameters: [text('uroculture', 'Uroculture')],
  },
  {
    examName: 'Hémoculture',
    category: 'Bactériologie',
    parameters: [text('hemoculture', 'Hémoculture')],
  },
  {
    examName: 'Coproculture',
    category: 'Bactériologie',
    parameters: [text('coproculture', 'Coproculture')],
  },
  {
    examName: 'Varicelle',
    category: 'Bactériologie',
    parameters: [qualitative('varicelle', 'Varicelle')],
  },
  {
    examName: 'Löwenstein',
    category: 'Bactériologie',
    aliases: ['Lowenstein'],
    parameters: [qualitative('lowenstein', 'Löwenstein')],
  },
  {
    examName: 'Frottis à frais',
    category: 'Bactériologie',
    parameters: [text('frottis', 'Frottis à frais')],
  },
  {
    examName: 'Spermogramme',
    category: 'Bactériologie',
    parameters: [text('spermogramme', 'Spermogramme')],
  },
  {
    examName: 'Test de Hühner',
    category: 'Bactériologie',
    parameters: [text('huhner', 'Test de Hühner')],
  },
  {
    examName: 'Cytologie du LCR',
    category: 'LCR et liquides de ponction',
    aliases: ['Cytologie'],
    parameters: [text('cyto_lcr', 'Cytologie')],
  },
  {
    examName: 'Réaction de Rivalta',
    category: 'LCR et liquides de ponction',
    aliases: ['Rivalta'],
    parameters: [qualitative('rivalta', 'Rivalta')],
  },
  {
    examName: 'Encre de Chine',
    category: 'LCR et liquides de ponction',
    parameters: [qualitative('encre', 'Encre de Chine', 'Négatif')],
  },
  {
    examName: 'Glucose du LCR',
    category: 'LCR et liquides de ponction',
    aliases: ['Glucose LCR'],
    parameters: [numeric('glu_lcr', 'Glucose', 'g/L', [])],
  },
  {
    examName: 'Chlore du LCR',
    category: 'LCR et liquides de ponction',
    aliases: ['Chlorure LCR'],
    parameters: [numeric('cl_lcr', 'Chlorure', 'mmol/L', [])],
  },
  {
    examName: 'Histopathologie',
    category: 'Histopathologie',
    parameters: [text('histo', 'Histopathologie')],
  },
  {
    examName: 'Biopsie',
    category: 'Histopathologie',
    parameters: [text('biopsie', 'Biopsie')],
  },
];

export function protocolNameKey(value: string) {
  return surgicalNameKey(value);
}
