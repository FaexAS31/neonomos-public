-- Normalize code_type values into consolidated taxonomy
-- Codes: penal, civil, proc_penales, proc_civiles, fiscal → "codigo"
UPDATE legal_codes
SET code_type = 'codigo'
WHERE code_type IN ('penal', 'civil', 'proc_penales', 'proc_civiles', 'fiscal');

-- Laws: all topic-specific types → "ley"
UPDATE legal_codes
SET code_type = 'ley'
WHERE code_type IN (
  'seguridad', 'salud', 'educacion', 'familia',
  'laboral', 'comercio', 'transparencia', 'responsabilidad',
  'electoral', 'amparo'
);

-- 'constitucion' and 'organica' remain unchanged
-- 'ley' remains unchanged
