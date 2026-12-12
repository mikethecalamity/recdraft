-- Re-cropping a player's photo later: the original picture is kept next to the
-- photo (same path with .src.jpg), and this is the square that was cut from it,
-- in the original's pixels: {"x": .., "y": .., "size": ..}.
alter table players add column photo_crop jsonb;
