UPDATE vehicle_wash_memos
SET special_note = CASE
  WHEN trim(memo) = trim(special_note) AND trim(memo) <> '' THEN trim(memo)
  WHEN trim(memo) <> '' AND trim(special_note) <> ''
    THEN trim(memo) || char(10) || trim(special_note)
  WHEN trim(memo) <> '' THEN trim(memo)
  ELSE trim(special_note)
END,
memo = '';
