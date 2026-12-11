-- A player can be in more than one package deal in an imported season.
alter table season_links drop constraint season_links_pkey;
alter table season_links add primary key (season_id, player_id, partner_id);
