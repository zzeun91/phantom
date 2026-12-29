UPDATE vehicles
SET
  owner_phone = replace(owner_phone, '-', ''),
  payer_phone = replace(payer_phone, '-', '')
WHERE instr(owner_phone, '-') > 0 OR instr(payer_phone, '-') > 0;
