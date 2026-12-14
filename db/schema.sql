-- ============================================================
-- USA Diving Staff Apps — Neon Database Schema
-- One project (neondb), 5 schemas, minimal connection usage
-- ============================================================

-- SCHEMA 1: schedule_builder
CREATE SCHEMA IF NOT EXISTS schedule_builder;

CREATE TABLE IF NOT EXISTS schedule_builder.schedules (
    id             TEXT PRIMARY KEY,
    name           TEXT NOT NULL,
    meet_type      TEXT,
    year           SMALLINT,
    is_builtin     BOOLEAN DEFAULT FALSE,
    publish_status TEXT DEFAULT 'draft',
    data           JSONB NOT NULL,
    created_at     TIMESTAMPTZ DEFAULT now(),
    updated_at     TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE IF NOT EXISTS schedule_builder.presence (
    editor_id   TEXT PRIMARY KEY,
    schedule_id TEXT,
    display_name TEXT DEFAULT 'Editor',
    updated_at  TIMESTAMPTZ DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_sb_year ON schedule_builder.schedules(year);
CREATE INDEX IF NOT EXISTS idx_sb_type ON schedule_builder.schedules(meet_type);

-- Add folder column for library organization (idempotent)
ALTER TABLE schedule_builder.schedules ADD COLUMN IF NOT EXISTS folder TEXT;
CREATE INDEX IF NOT EXISTS idx_sb_folder ON schedule_builder.schedules(folder);


-- SCHEMA 2: junior_results
CREATE SCHEMA IF NOT EXISTS junior_results;

CREATE TABLE IF NOT EXISTS junior_results.results (
    id           SERIAL PRIMARY KEY,
    year         SMALLINT NOT NULL,
    stage        TEXT NOT NULL,
    zone         TEXT,
    meet_name    TEXT,
    meet_date    DATE,
    athlete_name TEXT NOT NULL,
    club         TEXT,
    region       TEXT,
    age_group    TEXT,
    gender       TEXT,
    apparatus    TEXT,
    score        NUMERIC(8,2),
    place        SMALLINT,
    qualified    BOOLEAN DEFAULT FALSE,
    qual_type    TEXT,
    is_hps       BOOLEAN DEFAULT FALSE,
    is_foreign   BOOLEAN DEFAULT FALSE,
    is_dual      BOOLEAN DEFAULT FALSE,
    raw_data     JSONB,
    scraped_at   TIMESTAMPTZ DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_jr_year_stage ON junior_results.results(year, stage);
CREATE INDEX IF NOT EXISTS idx_jr_zone        ON junior_results.results(year, zone);
CREATE INDEX IF NOT EXISTS idx_jr_event       ON junior_results.results(year, age_group, gender, apparatus);
CREATE INDEX IF NOT EXISTS idx_jr_athlete     ON junior_results.results(year, athlete_name);

CREATE TABLE IF NOT EXISTS junior_results.scrape_log (
    id           SERIAL PRIMARY KEY,
    year         SMALLINT,
    stage        TEXT,
    zone         TEXT,
    rows_written INT,
    duration_ms  INT,
    status       TEXT DEFAULT 'ok',
    error_msg    TEXT,
    ran_at       TIMESTAMPTZ DEFAULT now()
);

-- Athlete status / eligibility metadata (foreign, dual, HPS, YMCA, already-qualified).
-- Single consolidated source, merged from the former junior-athlete-status.js and
-- ewc-data.js roster files. Seeded by neon-seed-athlete-status.yml.
CREATE TABLE IF NOT EXISTS junior_results.athlete_status (
    id                     BIGSERIAL PRIMARY KEY,
    dive_meets_id          TEXT,
    usa_diving_id          TEXT,
    name                   TEXT,
    first_name             TEXT,
    last_name              TEXT,
    gender                 TEXT,
    age_group              TEXT,
    region                 TEXT,
    zone                   TEXT,
    ewc_meet               TEXT,
    team                   TEXT,
    category               TEXT,
    athlete_type           TEXT,
    status_source          TEXT,
    hps                    BOOLEAN DEFAULT false,
    ymca                   BOOLEAN DEFAULT false,
    foreign_declared       BOOLEAN DEFAULT false,
    dual_declared          BOOLEAN DEFAULT false,
    dual_other_country     BOOLEAN DEFAULT false,
    federation_represented TEXT,
    already_nat_qual       BOOLEAN DEFAULT false,
    sources                TEXT,
    updated_at             TIMESTAMPTZ DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_jas_dmid ON junior_results.athlete_status(dive_meets_id);
CREATE INDEX IF NOT EXISTS idx_jas_name ON junior_results.athlete_status(lower(name));

-- Official Zone qualifying thresholds (average-score bar per zone per event).
-- Seeded by neon-seed-zone-thresholds.yml from the former junior-data.js officialThresholds.
CREATE TABLE IF NOT EXISTS junior_results.zone_thresholds (
    id              BIGSERIAL PRIMARY KEY,
    year            SMALLINT,
    zone            TEXT,
    meet_id         TEXT,
    event_id        TEXT,
    event_name      TEXT,
    event_key       TEXT,
    threshold_score NUMERIC,
    event_sort      INT,
    source_url      TEXT,
    updated_at      TIMESTAMPTZ DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_jzt_year_event ON junior_results.zone_thresholds(year, zone, event_key);

-- Snapshot of the "possible/projected" Junior Nationals field, published on demand from the
-- Junior Results Audit qualifier engine (advancesToNationals, after all merges/overrides) plus
-- the full HPS roster (athlete_status). Consumed read-only by Schedule Builder to pre-fill
-- projected entries and show athlete-load breakdowns by age group / gender / zone / E-W-C
-- while building a schedule. This is a point-in-time snapshot, replaced wholesale on each
-- publish — not a live feed. discipline is NULL for HPS roster members who have not yet
-- competed in a tracked event this cycle (apparatus not yet knowable).
CREATE TABLE IF NOT EXISTS junior_results.projected_nationals_field (
    id                  BIGSERIAL PRIMARY KEY,
    season              SMALLINT NOT NULL,
    diver_key           TEXT NOT NULL,
    athlete_name        TEXT NOT NULL,
    age_group           TEXT NOT NULL,
    gender              TEXT NOT NULL,
    discipline          TEXT,
    zone                TEXT,
    ewc_meet            TEXT,
    team                TEXT,
    qualification_path  TEXT NOT NULL,
    published_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_pnf_season ON junior_results.projected_nationals_field(season);
CREATE INDEX IF NOT EXISTS idx_pnf_lookup ON junior_results.projected_nationals_field(season, age_group, gender, discipline);


-- SCHEMA 3: hp_analytics
CREATE SCHEMA IF NOT EXISTS hp_analytics;

CREATE TABLE IF NOT EXISTS hp_analytics.athlete_summaries (
    id           SERIAL PRIMARY KEY,
    year         SMALLINT NOT NULL,
    athlete_name TEXT NOT NULL,
    club         TEXT,
    region       TEXT,
    gender       TEXT,
    age_group    TEXT,
    apparatus    TEXT,
    meet_count   SMALLINT,
    best_score   NUMERIC(8,2),
    avg_score    NUMERIC(8,2),
    result_count SMALLINT,
    data         JSONB,
    updated_at   TIMESTAMPTZ DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_hp_uniq  ON hp_analytics.athlete_summaries(year, athlete_name, apparatus);
CREATE INDEX IF NOT EXISTS idx_hp_group         ON hp_analytics.athlete_summaries(year, age_group, gender, apparatus);


-- SCHEMA 4: criteria_simulator
CREATE SCHEMA IF NOT EXISTS criteria_simulator;

CREATE TABLE IF NOT EXISTS criteria_simulator.scenarios (
    id          TEXT PRIMARY KEY,
    name        TEXT NOT NULL,
    description TEXT,
    criteria    JSONB NOT NULL,
    results     JSONB,
    created_at  TIMESTAMPTZ DEFAULT now(),
    updated_at  TIMESTAMPTZ DEFAULT now()
);


-- SCHEMA 5: app_meta
CREATE SCHEMA IF NOT EXISTS app_meta;

CREATE TABLE IF NOT EXISTS app_meta.config (
    key         TEXT PRIMARY KEY,
    value       TEXT,
    description TEXT,
    updated_at  TIMESTAMPTZ DEFAULT now()
);

INSERT INTO app_meta.config (key, value, description) VALUES
  ('current_season_year',      '2026', 'Active competition year for all apps'),
  ('scraper_last_run',         NULL,   'ISO timestamp of last GitHub Actions scraper run'),
  ('schedule_builder_version', '2',    'Schedule builder data schema version'),
  ('hp_analytics_version',     '1',    'HP analytics data schema version'),
  ('junior_results_version',   '1',    'Junior results data schema version')
ON CONFLICT (key) DO NOTHING;


-- Auto-update updated_at on writes
CREATE OR REPLACE FUNCTION update_updated_at()
RETURNS TRIGGER AS $$
BEGIN NEW.updated_at = now(); RETURN NEW; END;
$$ LANGUAGE plpgsql;

DO $$ BEGIN
  CREATE TRIGGER trg_sb_schedules BEFORE UPDATE ON schedule_builder.schedules
    FOR EACH ROW EXECUTE FUNCTION update_updated_at();
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TRIGGER trg_presence BEFORE UPDATE ON schedule_builder.presence
    FOR EACH ROW EXECUTE FUNCTION update_updated_at();
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TRIGGER trg_cs_scenarios BEFORE UPDATE ON criteria_simulator.scenarios
    FOR EACH ROW EXECUTE FUNCTION update_updated_at();
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TRIGGER trg_hp_summaries BEFORE UPDATE ON hp_analytics.athlete_summaries
    FOR EACH ROW EXECUTE FUNCTION update_updated_at();
EXCEPTION WHEN duplicate_object THEN NULL; END $$;


-- ============================================================
-- SCHEMA 6: core — raw event results from DiveMeets (ALL meets, all years)
-- Used by every app (junior results, HP analytics, criteria sim)
-- One row per (meet, event, round, athlete)
-- ============================================================
CREATE SCHEMA IF NOT EXISTS core;

CREATE TABLE IF NOT EXISTS core.event_results (
    id              BIGSERIAL PRIMARY KEY,
    -- DiveMeets identifiers
    meet_id_dm      TEXT,
    diver_id_dm     TEXT,
    team_id_dm      TEXT,
    -- Raw fields (verbatim from DiveMeets)
    meet_name       TEXT NOT NULL,
    event_name      TEXT NOT NULL,
    round           TEXT,
    diver_first     TEXT,
    diver_last      TEXT,
    team_name       TEXT,
    team_code       TEXT,
    place           SMALLINT,
    score           NUMERIC(10,2),
    -- Derived classification (set at import time)
    year            SMALLINT,
    stage           TEXT,        -- Regionals / Zones / EWC / Nationals / Senior-Nationals / Winter-Nationals / Open / Trials / Other
    event_level     TEXT,        -- Junior / Senior / Open / Other
    age_group       TEXT,        -- Group A / Group B / Group C / Group D / Senior / null
    gender          TEXT,        -- Boys / Girls / Men / Women / Mixed
    discipline      TEXT,        -- 1M / 3M / Platform / Synchro-3M / Synchro-Platform / etc.
    event_key       TEXT,        -- normalized: "Group A Boys 1M" (cross-year stable)
    is_synchro      BOOLEAN DEFAULT FALSE,
    is_junior_circuit BOOLEAN DEFAULT FALSE,  -- true iff stage in (Regionals, Zones, EWC, Nationals) and not Senior
    region          SMALLINT,    -- 1-12 for Regionals
    zone            TEXT,        -- A-F for Zones
    ewc_meet        TEXT,        -- East / West / Central
    -- House-keeping
    source_file     TEXT,
    imported_at     TIMESTAMPTZ DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_ev_year         ON core.event_results(year);
CREATE INDEX IF NOT EXISTS idx_ev_stage_year   ON core.event_results(stage, year);
CREATE INDEX IF NOT EXISTS idx_ev_diver        ON core.event_results(diver_id_dm);
CREATE INDEX IF NOT EXISTS idx_ev_event_key    ON core.event_results(event_key, year);
CREATE INDEX IF NOT EXISTS idx_ev_meet         ON core.event_results(meet_id_dm);
CREATE INDEX IF NOT EXISTS idx_ev_team         ON core.event_results(team_id_dm);
CREATE INDEX IF NOT EXISTS idx_ev_junior       ON core.event_results(year, is_junior_circuit) WHERE is_junior_circuit;
CREATE INDEX IF NOT EXISTS idx_ev_athlete_year ON core.event_results(diver_id_dm, year);

-- Athlete identity table (populated by import via INSERT...ON CONFLICT)
-- NOTE ON *_id_dm COLUMNS
-- DiveMeets identifiers are stored as TEXT throughout the `core` schema. That
-- is what the loaders write and what every working query assumes; the file
-- previously declared INTEGER, which was simply wrong and produced runtime
-- errors reading "operator does not exist: text = integer".
-- The same identifiers are INTEGER in the `divemeets` schema, so ANY join
-- across the two must cast:  core.event_results.meet_id_dm::text = divemeets.results.meet_id::text
-- Do not "fix" this by altering the live column types without a planned
-- migration: core.event_results is truncated and reloaded by neon-seed.yml and
-- is read by the junior qualification pipeline.

CREATE TABLE IF NOT EXISTS core.divers (
    diver_id_dm        TEXT PRIMARY KEY,
    first_name         TEXT,
    last_name          TEXT,
    current_team_id_dm TEXT,
    first_seen_year    SMALLINT,
    last_seen_year     SMALLINT,
    result_count       INT DEFAULT 0,
    notes              JSONB,
    updated_at         TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE IF NOT EXISTS core.teams (
    team_id_dm TEXT PRIMARY KEY,
    name       TEXT,
    code       TEXT,
    notes      JSONB,
    updated_at TIMESTAMPTZ DEFAULT now()
);

-- Helper view: junior circuit only, common subset apps will use
CREATE OR REPLACE VIEW core.junior_results AS
SELECT * FROM core.event_results
WHERE is_junior_circuit = TRUE
  AND is_synchro = FALSE;

-- Bump version
INSERT INTO app_meta.config (key, value, description) VALUES
  ('core_schema_version', '1', 'Core event_results schema version')
ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now();


-- ============================================================
-- MIGRATION: criteria simulator data + type widening for international IDs
-- Idempotent: safe to re-run.
-- ============================================================

-- Widen identifier columns to TEXT so they can hold both numeric DiveMeets IDs
-- (e.g. "11526") and World Aquatics IDs (e.g. "WA-4847", "WA-29edadbb-..." UUIDs,
-- and 3-letter country team codes like "CHN", "AUS", "MEX").
-- Each ALTER is guarded so the migration can re-run without error.

-- Drop dependent view so we can change the column types it references.
-- View is recreated immediately after the type migration completes.
DROP VIEW IF EXISTS core.junior_results;

DO $$ BEGIN
  IF (SELECT data_type FROM information_schema.columns
      WHERE table_schema='core' AND table_name='event_results' AND column_name='meet_id_dm') = 'integer' THEN
    ALTER TABLE core.event_results ALTER COLUMN meet_id_dm TYPE TEXT USING meet_id_dm::TEXT;
  END IF;
  IF (SELECT data_type FROM information_schema.columns
      WHERE table_schema='core' AND table_name='event_results' AND column_name='diver_id_dm') = 'integer' THEN
    ALTER TABLE core.event_results ALTER COLUMN diver_id_dm TYPE TEXT USING diver_id_dm::TEXT;
  END IF;
  IF (SELECT data_type FROM information_schema.columns
      WHERE table_schema='core' AND table_name='event_results' AND column_name='team_id_dm') = 'integer' THEN
    ALTER TABLE core.event_results ALTER COLUMN team_id_dm TYPE TEXT USING team_id_dm::TEXT;
  END IF;
  IF (SELECT data_type FROM information_schema.columns
      WHERE table_schema='core' AND table_name='divers' AND column_name='diver_id_dm') = 'integer' THEN
    ALTER TABLE core.divers ALTER COLUMN diver_id_dm TYPE TEXT USING diver_id_dm::TEXT;
  END IF;
  IF (SELECT data_type FROM information_schema.columns
      WHERE table_schema='core' AND table_name='divers' AND column_name='current_team_id_dm') = 'integer' THEN
    ALTER TABLE core.divers ALTER COLUMN current_team_id_dm TYPE TEXT USING current_team_id_dm::TEXT;
  END IF;
  IF (SELECT data_type FROM information_schema.columns
      WHERE table_schema='core' AND table_name='teams' AND column_name='team_id_dm') = 'integer' THEN
    ALTER TABLE core.teams ALTER COLUMN team_id_dm TYPE TEXT USING team_id_dm::TEXT;
  END IF;
END $$;

-- Recreate view (now references TEXT columns)
CREATE OR REPLACE VIEW core.junior_results AS
SELECT * FROM core.event_results
WHERE is_junior_circuit = TRUE
  AND is_synchro = FALSE;


-- ============================================================
-- core.result_phases — phase-level results (criteria simulator scope: 2024-2026)
-- 5,393 rows: USA Diving Senior/Junior Nationals, Trials, NCAA Championships,
-- World Aquatics Championships, World Cup, American Cup, etc.
-- Augments core.event_results with DD-sum, dive-count, and NCAA 5-cat scoring detail.
-- ============================================================
CREATE TABLE IF NOT EXISTS core.result_phases (
    id                                          BIGSERIAL PRIMARY KEY,
    meet_id                                     TEXT NOT NULL,
    event_id                                    TEXT NOT NULL,
    result_set_id                               TEXT NOT NULL,
    sheet_key                                   TEXT NOT NULL,
    diver_id                                    TEXT NOT NULL,
    diver_name                                  TEXT,
    team_name                                   TEXT,
    team_id                                     TEXT,
    nat                                         TEXT,
    place                                       NUMERIC(6,1),
    posted_score                                NUMERIC(10,2),
    phase_score_from_dives                      NUMERIC(10,2),
    phase_dive_count                            SMALLINT,
    phase_dd_sum                                NUMERIC(8,3),
    score_delta_posted_minus_phase              NUMERIC(10,4),
    score_is_cumulative                         BOOLEAN,
    score_analysis_mode                         TEXT,
    meet_name                                   TEXT,
    meet_year                                   SMALLINT,
    competition_family                          TEXT,
    competition_group                           TEXT,
    ncaa_division                               TEXT,
    gender                                      TEXT,
    discipline                                  TEXT,
    event_level                                 TEXT,
    age_group                                   TEXT,
    event_round                                 TEXT,
    round_stage                                 TEXT,
    is_synchronized                             BOOLEAN,
    source_system                               TEXT,
    ncaa_women_springboard_raw_6_dive_score     NUMERIC(10,2),
    ncaa_women_springboard_5cat_score           NUMERIC(10,2),
    ncaa_women_springboard_5cat_dd_sum          NUMERIC(8,3),
    ncaa_women_springboard_repeated_category    TEXT,
    ncaa_women_springboard_dropped_dive_number  TEXT,
    ncaa_women_springboard_dropped_dive_score   NUMERIC(10,2),
    ncaa_women_springboard_adjustment_status    TEXT,
    ncaa_women_springboard_adjustment_note      TEXT,
    imported_at                                 TIMESTAMPTZ DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_rp_natural ON core.result_phases(meet_id, event_id, result_set_id, diver_id, sheet_key);
CREATE INDEX IF NOT EXISTS idx_rp_diver        ON core.result_phases(diver_id);
CREATE INDEX IF NOT EXISTS idx_rp_meet         ON core.result_phases(meet_id);
CREATE INDEX IF NOT EXISTS idx_rp_year         ON core.result_phases(meet_year);
CREATE INDEX IF NOT EXISTS idx_rp_event        ON core.result_phases(meet_year, age_group, gender, discipline);
CREATE INDEX IF NOT EXISTS idx_rp_family       ON core.result_phases(competition_family, competition_group);


-- ============================================================
-- core.dive_sheets — per-dive detail (criteria simulator scope: 2024-2026)
-- 31,957 rows. One row per dive on a diver's sheet.
-- Join to result_phases on (meet_id, event_id, result_set_id, diver_id, sheet_key)
-- or to event_results on (meet_id_dm, diver_id_dm).
-- ============================================================
CREATE TABLE IF NOT EXISTS core.dive_sheets (
    id                          BIGSERIAL PRIMARY KEY,
    meet_id                     TEXT NOT NULL,
    event_id                    TEXT NOT NULL,
    result_set_id               TEXT NOT NULL,
    diver_id                    TEXT NOT NULL,
    sheet_key                   TEXT NOT NULL,
    dive_order                  SMALLINT NOT NULL,
    dive_number                 TEXT,
    height                      TEXT,
    description                 TEXT,
    dd                          NUMERIC(6,3),
    score                       NUMERIC(8,2),
    net_score                   NUMERIC(8,2),
    round_place                 NUMERIC(6,1),
    optional_voluntary          TEXT,
    judges_scores               TEXT,
    running_total_points        NUMERIC(10,2),
    diver_name                  TEXT,
    team_name                   TEXT,
    event_name                  TEXT,
    gender                      TEXT,
    discipline                  TEXT,
    round_stage                 TEXT,
    competition_family          TEXT,
    competition_group           TEXT,
    ncaa_division               TEXT,
    meet_year                   SMALLINT,
    dive_category_code          TEXT,
    dive_category_label         TEXT,
    ncaa_5cat_inclusion_status  TEXT,
    ncaa_5cat_inclusion_note    TEXT,
    imported_at                 TIMESTAMPTZ DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_ds_natural ON core.dive_sheets(meet_id, event_id, result_set_id, diver_id, sheet_key, dive_order);
CREATE INDEX IF NOT EXISTS idx_ds_diver        ON core.dive_sheets(diver_id);
CREATE INDEX IF NOT EXISTS idx_ds_meet         ON core.dive_sheets(meet_id);
CREATE INDEX IF NOT EXISTS idx_ds_year         ON core.dive_sheets(meet_year);
CREATE INDEX IF NOT EXISTS idx_ds_dd           ON core.dive_sheets(dd);
CREATE INDEX IF NOT EXISTS idx_ds_category     ON core.dive_sheets(dive_category_code);
CREATE INDEX IF NOT EXISTS idx_ds_optional     ON core.dive_sheets(meet_year, discipline) WHERE optional_voluntary = 'O';

-- ---------------------------------------------------------------------------
-- core.zone_qualifier_lists — the OFFICIAL Zone->Nationals qualifier lists that
-- DiveMeets publishes at /QualificationLists/USADivingJOZones_{year}/ShowQualifiers/{meet}_{event}
-- These are NOT event results. They are the adjudicated top-N-per-event lists
-- USA Diving publishes as the authoritative Zone qualifiers, and they include
-- entries that never appear in a single event's result table (a diver can
-- qualify from a higher-scoring performance elsewhere). junior-data.js carries
-- these as `officialZoneQualifiers` / synthetic `sourceRow='synthetic_from_oqz'`
-- rows; this table is their durable home in Neon so the qualification pipeline
-- can be rebuilt from the database instead of a scraped SQLite file.
--
-- Row grain: one qualifier line (rank) per (meet_id, event_id). The optional
-- "*Nth Place Qualifying Score" average-score marker line each list carries is
-- stored with is_avg_score_marker = true and rank = NULL.
CREATE TABLE IF NOT EXISTS core.zone_qualifier_lists (
    id                   BIGSERIAL PRIMARY KEY,
    year                 SMALLINT NOT NULL,
    zone                 TEXT     NOT NULL,          -- 'A'..'F'
    meet_id_dm           TEXT     NOT NULL,          -- Zone meet id, e.g. '12878'
    event_id_dm          TEXT     NOT NULL,          -- DiveMeets event id, e.g. '30520'
    event_name           TEXT,                       -- 'Group A Girls 1m (16-18) - Final'
    event_key            TEXT,                       -- normalized 'Group A Girls 1M'
    age_group            TEXT,                       -- 'Group A' / 'Group B'
    gender               TEXT,                       -- 'Boys' / 'Girls'
    discipline           TEXT,                       -- '1M' / '3M'
    rank                 SMALLINT,                   -- qualifier rank (NULL for the marker row)
    diver_id_dm          TEXT,                       -- /Profile/{id}
    diver_name           TEXT,
    team_name            TEXT,
    team_id_dm           TEXT,                       -- /TeamProfile/{id}
    region_label         TEXT,                       -- 'Region 1'
    region_meet_id_dm    TEXT,                       -- /MeetResults/{id} the score came from
    score                NUMERIC,
    score_text           TEXT,                       -- verbatim '387.70'
    sheet_url            TEXT,                       -- DiveSheetResults link, verbatim
    is_avg_score_marker  BOOLEAN NOT NULL DEFAULT false,
    source_url           TEXT,
    imported_at          TIMESTAMPTZ DEFAULT now()
);
-- One row per qualifier line. rank is NULL only for the marker row, so the
-- marker is keyed separately (a partial unique index per event for it).
CREATE UNIQUE INDEX IF NOT EXISTS idx_zql_natural
    ON core.zone_qualifier_lists(year, meet_id_dm, event_id_dm, rank)
    WHERE rank IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS idx_zql_marker
    ON core.zone_qualifier_lists(year, meet_id_dm, event_id_dm)
    WHERE is_avg_score_marker;
CREATE INDEX IF NOT EXISTS idx_zql_year   ON core.zone_qualifier_lists(year);
CREATE INDEX IF NOT EXISTS idx_zql_event  ON core.zone_qualifier_lists(year, event_key);
CREATE INDEX IF NOT EXISTS idx_zql_diver  ON core.zone_qualifier_lists(diver_id_dm);
CREATE INDEX IF NOT EXISTS idx_zql_zone   ON core.zone_qualifier_lists(year, zone);

-- Bump version
INSERT INTO app_meta.config (key, value, description) VALUES
  ('criteria_simulator_data_version', '1', 'Criteria sim phases + dive sheets in core')
ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now();

-- DiveMeets live entry counts, refreshed by .github/workflows/divemeets-entries.yml.
-- One row per (meet, DiveMeets event id); the workflow upserts on every run so
-- fetched_at always reflects the latest scrape. Read by Schedule Builder's
-- "Sync actual entries" feature.
CREATE TABLE IF NOT EXISTS junior_results.meet_entries (
    meet_id_dm   TEXT NOT NULL,
    event_id_dm  TEXT NOT NULL,
    event_name   TEXT NOT NULL,
    age_group    TEXT,
    gender       TEXT,
    discipline   TEXT,
    round        TEXT,
    entries      INTEGER NOT NULL DEFAULT 0,
    fetched_at   TIMESTAMPTZ DEFAULT now(),
    PRIMARY KEY (meet_id_dm, event_id_dm)
);
CREATE INDEX IF NOT EXISTS idx_meet_entries_meet ON junior_results.meet_entries(meet_id_dm);

-- Per-diver registered entrants from DiveSheets pages, refreshed alongside
-- meet_entries by the same workflow. diver_key uses the projected-field
-- convention ('nm:' + lowercased whitespace-collapsed name) so registered
-- entrants JOIN directly to junior_results.projected_nationals_field.
CREATE TABLE IF NOT EXISTS junior_results.meet_entrants (
    meet_id_dm     TEXT NOT NULL,
    event_id_dm    TEXT NOT NULL,
    dm_profile_id  TEXT NOT NULL,
    diver_name     TEXT NOT NULL,
    team_id_dm     TEXT,
    team           TEXT,
    diver_key      TEXT NOT NULL,
    age_group      TEXT,
    gender         TEXT,
    discipline     TEXT,
    fetched_at     TIMESTAMPTZ DEFAULT now(),
    PRIMARY KEY (meet_id_dm, event_id_dm, dm_profile_id)
);
CREATE INDEX IF NOT EXISTS idx_meet_entrants_meet  ON junior_results.meet_entrants(meet_id_dm);
CREATE INDEX IF NOT EXISTS idx_meet_entrants_key   ON junior_results.meet_entrants(diver_key);


-- ============================================================
-- SCHEMA: season_calendar — cloud sync for the Season Calendar Planner
-- Single shared document (one row, id='main') holding the whole
-- events + versions payload as JSONB, so all staff see the same
-- working draft instead of separate per-device localStorage copies.
-- ============================================================
CREATE SCHEMA IF NOT EXISTS season_calendar;

CREATE TABLE IF NOT EXISTS season_calendar.calendar (
    id          TEXT PRIMARY KEY DEFAULT 'main',
    data        JSONB NOT NULL,
    updated_by  TEXT,
    updated_at  TIMESTAMPTZ DEFAULT now()
);

-- Self-heal: an earlier version of this table existed without updated_by
-- and without the 'main' default on id. Idempotent guards fix either state.
ALTER TABLE season_calendar.calendar ADD COLUMN IF NOT EXISTS updated_by TEXT;
ALTER TABLE season_calendar.calendar ALTER COLUMN id SET DEFAULT 'main';

DO $$ BEGIN
  CREATE TRIGGER trg_season_calendar BEFORE UPDATE ON season_calendar.calendar
    FOR EACH ROW EXECUTE FUNCTION update_updated_at();
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

INSERT INTO app_meta.config (key, value, description) VALUES
  ('season_calendar_version', '1', 'Season Calendar Planner data schema version')
ON CONFLICT (key) DO NOTHING;

-- ============================================================
-- SCHEMA: deckside — sponsorship inventory, venue photo zones and
-- broadcast commercial time. One shared document (id='main') as
-- JSONB, plus the venue photos and sponsor artwork it refers to
-- (stored here as data URLs so they stay off the public site).
-- ============================================================
CREATE SCHEMA IF NOT EXISTS deckside;

CREATE TABLE IF NOT EXISTS deckside.workspace (
    id          TEXT PRIMARY KEY DEFAULT 'main',
    data        JSONB NOT NULL,
    updated_by  TEXT,
    updated_at  TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE IF NOT EXISTS deckside.files (
    id          TEXT PRIMARY KEY,
    name        TEXT,
    data        TEXT NOT NULL,
    bytes       INTEGER,
    created_at  TIMESTAMPTZ DEFAULT now()
);

DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'usad_app') THEN
    GRANT USAGE ON SCHEMA deckside TO usad_app;
    GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA deckside TO usad_app;
    ALTER DEFAULT PRIVILEGES IN SCHEMA deckside
      GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO usad_app;
  END IF;
END $$;

-- ============================================================================
-- scoresandmore: scraped data from scoresandmore.live (Dive Live / AAU Diving)
-- Populated by db/scripts/sm_scrape.py via .github/workflows/scoresandmore-scrape.yml.
-- Every table keeps the full parsed source row in `data` JSONB (zero data loss).
-- ============================================================================
CREATE SCHEMA IF NOT EXISTS scoresandmore;

CREATE TABLE IF NOT EXISTS scoresandmore.meets (
  meet_id     integer PRIMARY KEY,
  meet_name   text,
  start_date  date,
  end_date    date,
  data        jsonb NOT NULL,
  scraped_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS scoresandmore.meet_events (
  id          bigserial PRIMARY KEY,
  -- event_id can legitimately repeat in the source events list (observed:
  -- event 37592 listed twice at meet 6925) — preserved verbatim, so NOT a PK.
  event_id    integer NOT NULL,
  meet_id     integer NOT NULL,
  meet_name   text,
  event_date  date,
  session     text,
  event_title text,
  rounds      integer,
  num_dives   integer,
  gender      text,
  novice      text,
  synchro     text,
  results_url text,
  data        jsonb NOT NULL,
  scraped_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS sm_meet_events_meet ON scoresandmore.meet_events(meet_id);
CREATE INDEX IF NOT EXISTS sm_meet_events_event ON scoresandmore.meet_events(event_id);
-- Migration for tables created before the surrogate-PK change:
ALTER TABLE scoresandmore.meet_events ADD COLUMN IF NOT EXISTS id bigserial;
DO $$ BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_constraint c
    WHERE c.conrelid = 'scoresandmore.meet_events'::regclass
      AND c.contype = 'p'
      AND (SELECT attname FROM pg_attribute
           WHERE attrelid = c.conrelid AND attnum = c.conkey[1]) = 'event_id'
  ) THEN
    ALTER TABLE scoresandmore.meet_events DROP CONSTRAINT meet_events_pkey;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'scoresandmore.meet_events'::regclass AND contype = 'p'
  ) THEN
    ALTER TABLE scoresandmore.meet_events ADD PRIMARY KEY (id);
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS scoresandmore.event_results (
  id          bigserial PRIMARY KEY,
  meet_id     integer NOT NULL,
  event_id    integer NOT NULL,
  place       text,
  diver_name  text,      -- verbatim from source, incl. any "(Ex.)" prefix
  -- true when the source lists the diver as exhibition ("(Ex.)" name prefix);
  -- exhibition divers carry their own place numbers within an event
  is_exhibition boolean NOT NULL DEFAULT false,
  grad_year   text,
  team_name   text,
  total       numeric,
  vols_total  numeric,
  opts_total  numeric,
  team_points numeric,
  diver_id    integer,   -- from Dive Live sheet URL /DiveList/{diver_id}-{sheet_id}
  sheet_id    integer,
  pdf_url     text,
  sheet_url   text,
  data        jsonb NOT NULL,
  scraped_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS sm_event_results_event ON scoresandmore.event_results(event_id);
CREATE INDEX IF NOT EXISTS sm_event_results_meet  ON scoresandmore.event_results(meet_id);
CREATE INDEX IF NOT EXISTS sm_event_results_diver ON scoresandmore.event_results(diver_id);
-- Migration for tables created before the exhibition flag:
ALTER TABLE scoresandmore.event_results
  ADD COLUMN IF NOT EXISTS is_exhibition boolean NOT NULL DEFAULT false;

CREATE TABLE IF NOT EXISTS scoresandmore.team_points (
  id         bigserial PRIMARY KEY,
  meet_id    integer NOT NULL,
  team_name  text,
  points     numeric,
  data       jsonb NOT NULL,
  scraped_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS sm_team_points_meet ON scoresandmore.team_points(meet_id);

CREATE TABLE IF NOT EXISTS scoresandmore.coach_points (
  id         bigserial PRIMARY KEY,
  meet_id    integer NOT NULL,
  coach_name text,
  team_name  text,
  points     numeric,
  data       jsonb NOT NULL,
  scraped_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS sm_coach_points_meet ON scoresandmore.coach_points(meet_id);

-- ============================================================
-- DiveMeets crawl registry (divemeets schema)
-- Catalog of every new.divemeets.com meet id, crawled newest-first.
-- Status flags let results/dive-sheet crawlers drain work by year
-- (2026 -> 2016) without re-scraping anything already in core.*.
-- ============================================================
CREATE SCHEMA IF NOT EXISTS divemeets;

CREATE TABLE IF NOT EXISTS divemeets.meets (
  meet_id      integer PRIMARY KEY,
  http_status  integer,              -- 200 = page exists, 404 = dead id
  meet_name    text,
  venue        text,
  start_date   date,
  end_date     date,
  dates_raw    text,
  address      text,
  sanction     text,                 -- "Sanctioning Body" from MeetInfo
  meet_type    text,
  info         jsonb,                -- all labeled MeetInfo fields, verbatim
  results_done boolean NOT NULL DEFAULT false,
  sheets_done  boolean NOT NULL DEFAULT false,
  crawled_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS dm_meets_year     ON divemeets.meets(start_date);
CREATE INDEX IF NOT EXISTS dm_meets_sanction ON divemeets.meets(sanction);

-- DiveMeets results layer (phase 2): every event + placement row per meet,
-- crawled from the divemeets.meets registry newest-first.
CREATE TABLE IF NOT EXISTS divemeets.events (
  id         bigserial PRIMARY KEY,
  meet_id    integer NOT NULL,
  event_id   integer NOT NULL,
  round      text NOT NULL,      -- "1"=Prelim/Quarterfinal, "9"=Final, etc.
  title      text,
  entries    integer,
  event_date date,
  UNIQUE (meet_id, event_id, round)
);
CREATE INDEX IF NOT EXISTS dm_events_meet ON divemeets.events(meet_id);

CREATE TABLE IF NOT EXISTS divemeets.results (
  id         bigserial PRIMARY KEY,
  meet_id    integer NOT NULL,
  event_id   integer NOT NULL,
  round      text NOT NULL,
  place      text,               -- verbatim (can be non-numeric for Ex./DQ)
  diver_name text,
  profile_id integer,            -- stable DiveMeets athlete id
  team_name  text,
  team_id    integer,
  score      numeric,
  diff_first numeric,
  sheet_key  bigint              -- key for the DiveSheetResults page (phase 3)
);
CREATE INDEX IF NOT EXISTS dm_results_meet    ON divemeets.results(meet_id);
CREATE INDEX IF NOT EXISTS dm_results_profile ON divemeets.results(profile_id);
CREATE INDEX IF NOT EXISTS dm_results_event   ON divemeets.results(meet_id, event_id, round);
-- Synchronized placings list TWO athletes and TWO clubs on one row. The base
-- diver_name/profile_id/team_name/team_id columns hold the first; these hold
-- the partner, and are null on individual events. Added 2026-08-04: without
-- them the crawler kept only one diver per synchro pair, which made synchro
-- team points impossible to attribute (a pair is frequently cross-club, and
-- the points are split between the two clubs).
ALTER TABLE divemeets.results ADD COLUMN IF NOT EXISTS diver2_name text;
ALTER TABLE divemeets.results ADD COLUMN IF NOT EXISTS profile2_id integer;
ALTER TABLE divemeets.results ADD COLUMN IF NOT EXISTS team2_name  text;
ALTER TABLE divemeets.results ADD COLUMN IF NOT EXISTS team2_id    integer;
CREATE INDEX IF NOT EXISTS dm_results_profile2 ON divemeets.results(profile2_id);
-- crawl bookkeeping on the registry
ALTER TABLE divemeets.meets ADD COLUMN IF NOT EXISTS results_note text;
ALTER TABLE divemeets.meets ADD COLUMN IF NOT EXISTS results_crawled_at timestamptz;
-- Per-meet failure counter so one un-crawlable meet cannot poison the head of
-- the results queue forever (queue is ordered newest-first and the crawler used
-- to re-raise, killing every scheduled run on the same meet).
ALTER TABLE divemeets.meets ADD COLUMN IF NOT EXISTS results_attempts integer NOT NULL DEFAULT 0;

-- ScoresAndMore (Dive Live) coverage gaps: events whose results grid exceeded
-- Zoho's 200-row cap and were therefore skipped rather than ingested partially.
-- Lets the apps distinguish "this event had no entrants" from "we could not
-- fetch this event".
-- Gender derived for athlete members by name-matching Junior Circuit results
-- (core.event_results carries gender; the Webpoint export does not). Only
-- unambiguous name matches are stored; validated at 96.4% age-group agreement.
CREATE TABLE IF NOT EXISTS membership.member_gender (
  member_id  text PRIMARY KEY,
  gender     text NOT NULL,
  source     text NOT NULL,
  match_name text,
  derived_at timestamptz NOT NULL DEFAULT now()
);

-- ============================================================
-- Dive Live meet classification + AAU/USAD overlap
-- Dive Live carries NO sanctioning field and only ~28% of meets name a body,
-- so classification is name-evidence only and every row records the rule and
-- rule_version that produced it. Rebuilt wholesale by build_aau_overlap.py.
-- ============================================================
CREATE TABLE IF NOT EXISTS scoresandmore.meet_classification (
  meet_id            integer PRIMARY KEY,
  meet_name          text,
  start_date         date,
  body               text,     -- aau | ncaa | hs | ymca | masters | other | unknown
  series             text,     -- aau_nationals | aau_rwb_qualifier | ...
  rwb_color          text,     -- red | white | blue   (RWB series only)
  rwb_region         text,     -- north | south | central
  is_domestic_aau    boolean NOT NULL DEFAULT false,
  rule               text,     -- which rule fired
  rule_version       text,     -- bump on any rule change; makes rows reproducible
  source_diver_count integer,  -- Dive Live catalog "# divers", available even
                               -- for meets whose results are not yet crawled
  classified_at      timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS sm_mc_aau    ON scoresandmore.meet_classification(is_domestic_aau);
CREATE INDEX IF NOT EXISTS sm_mc_series ON scoresandmore.meet_classification(series);
CREATE INDEX IF NOT EXISTS sm_mc_date   ON scoresandmore.meet_classification(start_date);

-- Aggregates ONLY. No name, member_id, or diver_id pairing is persisted: the
-- match runs in CI under owner credentials and writes only these counts, so
-- the publicly-readable role never gains a route back to member identities.
CREATE TABLE IF NOT EXISTS scoresandmore.aau_usad_overlap (
  cohort_year    integer NOT NULL,
  match_tier     text    NOT NULL,   -- exact | nickname | initial
  aau_divers     integer NOT NULL,
  matched_usad   integer,            -- NULL when membership_data_available is false, never 0
  match_pct      numeric,            -- NULL under the same condition
  method_version text,
  rule_version   text,
  computed_at    timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (cohort_year, match_tier)
);
-- membership.members only carries 2024-2026 (2026-09-21). A cohort year with
-- no membership snapshot to check against is NOT the same as "checked, zero
-- overlap" -- matched_usad/match_pct must read NULL for it, not 0.
-- The CREATE TABLE above only takes effect on a brand-new database; the live
-- table already existed with matched_usad NOT NULL, so that constraint has
-- to be dropped explicitly or every NULL write for an unavailable year fails.
ALTER TABLE scoresandmore.aau_usad_overlap
  ADD COLUMN IF NOT EXISTS membership_data_available boolean NOT NULL DEFAULT true;
ALTER TABLE scoresandmore.aau_usad_overlap
  ALTER COLUMN matched_usad DROP NOT NULL;

-- Same aggregates-only rule as above, broken out by gender, USAD-comparable
-- age group (D/C/B/A/19PLUS, or OTHER_MIXED_UNGROUPED for AAU brackets that
-- straddle more than one USAD bucket -- see db/scripts/aau_age_group.py) and
-- apparatus (1M/3M/Platform/OTHER). Populated by build_aau_overlap.py.
CREATE TABLE IF NOT EXISTS scoresandmore.aau_usad_overlap_detail (
  cohort_year              integer NOT NULL,
  gender                   text    NOT NULL,   -- Male | Female | Any | Unknown
  usad_group               text    NOT NULL,   -- D | C | B | A | 19PLUS | OTHER_MIXED_UNGROUPED
  apparatus                text    NOT NULL,   -- 1M | 3M | Platform | OTHER
  match_tier               text    NOT NULL,   -- exact | nickname | initial
  aau_divers               integer NOT NULL,
  matched_usad             integer,            -- NULL when membership_data_available is false
  match_pct                numeric,
  membership_data_available boolean NOT NULL DEFAULT true,
  method_version           text,
  rule_version             text,
  age_group_rule_version   text,
  computed_at              timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (cohort_year, gender, usad_group, apparatus, match_tier)
);

-- Verified-qualifying-score check for AAU (Summer) Nationals entrants, from
-- db/scripts/aau_qualifying_check.py. Aggregates only (see that script for
-- what "verified" does and does not mean).
CREATE TABLE IF NOT EXISTS scoresandmore.aau_qualifying_check (
  cohort_year              integer NOT NULL PRIMARY KEY,
  entrants                 integer NOT NULL,
  verified_dive_live_only  integer NOT NULL,
  verified_usad_only       integer NOT NULL,
  verified_both            integer NOT NULL,
  verified_total           integer NOT NULL,
  unverified               integer NOT NULL,
  verified_pct             numeric,
  method_version           text,
  scores_rule_version      text,
  age_group_rule_version   text,
  computed_at              timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS scoresandmore.aau_qualifying_check_detail (
  cohort_year              integer NOT NULL,
  usad_group               text    NOT NULL,   -- D | C | B | A (age-group only)
  gender                   text    NOT NULL,   -- Boys | Girls
  apparatus                text    NOT NULL,   -- 1M | 3M | Platform
  entrants                 integer NOT NULL,
  verified_dive_live_only  integer NOT NULL,
  verified_usad_only       integer NOT NULL,
  verified_both            integer NOT NULL,
  verified_total           integer NOT NULL,
  unverified               integer NOT NULL,
  verified_pct             numeric,
  method_version           text,
  scores_rule_version      text,
  age_group_rule_version   text,
  computed_at              timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (cohort_year, usad_group, gender, apparatus)
);

-- Estimated AAU membership size (unique event-entry names, since AAU
-- publishes no membership numbers of its own) from db/scripts/
-- aau_membership_estimate.py. Both identity keys kept side by side -- see
-- that script's docstring for why neither is treated as definitive.
CREATE TABLE IF NOT EXISTS scoresandmore.aau_membership_estimate (
  cohort_year             integer NOT NULL PRIMARY KEY,
  unique_names            integer NOT NULL,
  unique_diver_ids        integer NOT NULL,
  method_version          text,
  age_group_rule_version  text,
  computed_at             timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS scoresandmore.aau_membership_estimate_detail (
  cohort_year             integer NOT NULL,
  gender                  text    NOT NULL,   -- Boys | Girls
  usad_group              text    NOT NULL,   -- D | C | B | A | 19PLUS | OTHER
  unique_names            integer NOT NULL,
  unique_diver_ids        integer NOT NULL,
  method_version          text,
  age_group_rule_version  text,
  computed_at             timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (cohort_year, gender, usad_group)
);

GRANT SELECT ON scoresandmore.meet_classification         TO usad_app;
GRANT SELECT ON scoresandmore.aau_usad_overlap            TO usad_app;
GRANT SELECT ON scoresandmore.aau_usad_overlap_detail     TO usad_app;
GRANT SELECT ON scoresandmore.aau_qualifying_check        TO usad_app;
GRANT SELECT ON scoresandmore.aau_qualifying_check_detail TO usad_app;
GRANT SELECT ON scoresandmore.aau_membership_estimate        TO usad_app;
GRANT SELECT ON scoresandmore.aau_membership_estimate_detail TO usad_app;

CREATE TABLE IF NOT EXISTS scoresandmore.scrape_gaps (
  meet_id  integer NOT NULL,
  event_id integer NOT NULL,
  reason   text,
  noted_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (meet_id, event_id)
);

-- ═══════════════════════════════════════════════════════════════════════
-- season_calendar.meet_deadlines — DiveMeets MeetInfo deadline pulls
-- Populated by db/scripts/fetch_meet_deadlines.py
-- (.github/workflows/divemeets-deadlines.yml — weekly cron + on-demand).
-- One row per DiveMeets meet id referenced by a Season Calendar event.
-- ═══════════════════════════════════════════════════════════════════════
CREATE TABLE IF NOT EXISTS season_calendar.meet_deadlines (
  dm_id      text PRIMARY KEY,      -- DiveMeets meet id (verbatim string)
  meet_name  text,                  -- meet name as shown on MeetInfo page
  meet_dates text,                  -- raw date-range line from MeetInfo page
  deadlines  jsonb NOT NULL DEFAULT '{}'::jsonb,
  -- deadlines shape:
  -- { "signupCloses": {"raw": "...", "date": "YYYY-MM-DD"|null, "time": "HH:MM"|null},
  --   "lateFee":      {"raw": "...", "date": "YYYY-MM-DD"|null, "time": "HH:MM"|null},
  --   "feePerEvent":  "$115.00" | null,
  --   "error":        "..." (present only when the fetch/parse failed) }
  fetched_at timestamptz NOT NULL DEFAULT now()
);

-- DiveMeets dive-sheet layer (phase 3): every individual dive for every
-- placement row in divemeets.results, keyed by the sheet_key captured there.
CREATE TABLE IF NOT EXISTS divemeets.sheet_dives (
  id          bigserial PRIMARY KEY,
  meet_id     integer NOT NULL,
  event_id    integer NOT NULL,
  round       text NOT NULL,
  profile_id  integer NOT NULL,
  sheet_key   bigint NOT NULL,
  dive_order  integer NOT NULL,
  dive_number text,
  height      text,
  description text,
  net_score   numeric,
  dd          numeric,
  score       numeric,
  round_place numeric,
  opt_vol     text,              -- DiveMeets' own V/O flag per dive
  UNIQUE (meet_id, event_id, round, profile_id, dive_order)
);
CREATE INDEX IF NOT EXISTS dm_sheet_dives_meet    ON divemeets.sheet_dives(meet_id);
CREATE INDEX IF NOT EXISTS dm_sheet_dives_profile ON divemeets.sheet_dives(profile_id);
ALTER TABLE divemeets.meets ADD COLUMN IF NOT EXISTS sheets_note text;
ALTER TABLE divemeets.meets ADD COLUMN IF NOT EXISTS sheets_crawled_at timestamptz;

-- Targeted crawl queue. The results/sheets crawlers normally drain a whole
-- sanction (USA Diving, AAU). NCAA is different: the registry holds 7,200+
-- NCAA meets, of which only D1 conference/national/zone championships are
-- wanted, so those crawlers also accept TARGET_TAG and pull their queue from
-- this table instead of the sanction filter. Seeded (and re-seeded as new
-- seasons appear) by db/scripts/queue_ncaa_targets.py.
--   tag examples: ncaa_d1_national, ncaa_d1_conference, ncaa_zone,
--                 ncaa_d1_conference_multidiv  (ECAC/Metropolitan — kept
--                 separable because those championships mix divisions)
CREATE TABLE IF NOT EXISTS divemeets.crawl_targets (
  meet_id    integer PRIMARY KEY,
  tag        text NOT NULL,
  label      text,
  want_sheets boolean NOT NULL DEFAULT true,
  added_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS dm_crawl_targets_tag ON divemeets.crawl_targets(tag);


-- SCHEMA 10: membership — Membership Analytics app
-- PII POLICY (agreed 2026-07-20): NEVER load street addresses, emails,
-- phone numbers, or parent contact info into this schema. Analytical
-- fields only: identity (id/name), geography (city/state/zip), birth date
-- (needed for age-group analysis + DiveMeets matching), membership metadata.
CREATE SCHEMA IF NOT EXISTS membership;

CREATE TABLE IF NOT EXISTS membership.members (
    member_id       TEXT NOT NULL,
    membership_year SMALLINT NOT NULL,
    membership_type TEXT NOT NULL DEFAULT '',
    first_name      TEXT,
    last_name       TEXT,
    city            TEXT,
    state           TEXT,
    zip             TEXT,
    zip5            TEXT,
    country         TEXT,
    birth_date      DATE,
    start_date      DATE,
    exp_date        DATE,
    association     TEXT,
    club            TEXT,
    member_status   TEXT,
    loaded_at       TIMESTAMPTZ DEFAULT now(),
    PRIMARY KEY (member_id, membership_year, membership_type)
);
CREATE INDEX IF NOT EXISTS idx_mem_year   ON membership.members(membership_year);
CREATE INDEX IF NOT EXISTS idx_mem_assoc  ON membership.members(association);
CREATE INDEX IF NOT EXISTS idx_mem_state  ON membership.members(state);
CREATE INDEX IF NOT EXISTS idx_mem_zip5   ON membership.members(zip5);
CREATE INDEX IF NOT EXISTS idx_mem_id     ON membership.members(member_id);

CREATE TABLE IF NOT EXISTS membership.ingest_log (
    id SERIAL PRIMARY KEY,
    membership_year SMALLINT,
    source_file TEXT,
    row_count INT,
    loaded_at TIMESTAMPTZ DEFAULT now(),
    notes TEXT
);

-- able to alter who advances. Consumers filter on sanction and in_circuit.
CREATE TABLE IF NOT EXISTS divemeets.event_class (
    meet_id       INTEGER NOT NULL,
    event_id      INTEGER NOT NULL,
    round         TEXT    NOT NULL,
    title         TEXT,
    sanction      TEXT,
    meet_year     SMALLINT,
    age_group     TEXT,
    gender        TEXT,
    discipline    TEXT,
    round_label   TEXT,
    is_synchro    BOOLEAN DEFAULT FALSE,
    parsed_ok     BOOLEAN DEFAULT FALSE,
    in_circuit    BOOLEAN DEFAULT FALSE,
    classified_at TIMESTAMPTZ DEFAULT now(),
    PRIMARY KEY (meet_id, event_id, round)
);
CREATE INDEX IF NOT EXISTS idx_evclass_sanction ON divemeets.event_class(sanction, meet_year);
CREATE INDEX IF NOT EXISTS idx_evclass_cell ON divemeets.event_class(age_group, gender, discipline);

-- reported rather than applied silently.
CREATE TABLE IF NOT EXISTS membership.pathways (
    id          TEXT PRIMARY KEY,
    name        TEXT NOT NULL,
    notes       TEXT,
    levels      SMALLINT,
    data        JSONB NOT NULL,
    updated_at  TIMESTAMPTZ DEFAULT now()
);

-- Schedule templates (Boundary Studio / Scenario Schedule Studio): the day-by-
-- day STRUCTURE of a meet week -- training days, which age groups compete
-- which days, where a synchro or other special event sits -- independent of
-- any one scenario's entry counts. A template's `data.blocks[]` is ordered
-- day-blocks ({type: training|competition|mixed, groups, label, notes,
-- extraEvents}); applying a template to a scenario's projected (or real
-- historical) per-cell entries is what actually produces a schedule. Same
-- reasoning as membership.pathways: reusable across scenarios rather than
-- redrawn by hand each time one is needed.
CREATE TABLE IF NOT EXISTS membership.schedule_templates (
    id          TEXT PRIMARY KEY,
    name        TEXT NOT NULL,
    notes       TEXT,
    data        JSONB NOT NULL,
    created_at  TIMESTAMPTZ DEFAULT now(),
    updated_at  TIMESTAMPTZ DEFAULT now()
);

-- Boundary Studio scenarios (Membership Analytics)
CREATE TABLE IF NOT EXISTS membership.boundary_scenarios (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    data JSONB NOT NULL,
    created_at TIMESTAMPTZ DEFAULT now(),
    updated_at TIMESTAMPTZ DEFAULT now()
);

-- Saved maps (Boundary Studio): a county assignment with its level grouping
-- and names, saved and named on its own so it can be put under any scenario.
CREATE TABLE IF NOT EXISTS membership.boundary_maps (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    data JSONB NOT NULL,
    created_at TIMESTAMPTZ DEFAULT now(),
    updated_at TIMESTAMPTZ DEFAULT now()
);

-- Saved report definitions (Membership Analytics -> Reports -> Comparison
-- reports). `config` holds what to compare (saved Boundary Studio scenarios
-- and/or the 2025 / 2026 structures), the column labels, the title and the
-- sections. Only the recipe is stored; every figure is recomputed from live
-- data each time the report is generated.
CREATE TABLE IF NOT EXISTS membership.report_definitions (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    kind TEXT NOT NULL,
    config JSONB NOT NULL,
    created_at TIMESTAMPTZ DEFAULT now(),
    updated_at TIMESTAMPTZ DEFAULT now()
);

-- Pricing Studio scenarios (Membership Analytics): membership + event fee cards,
-- elasticity assumptions and flow overrides, bound to a boundary scenario id.
CREATE TABLE IF NOT EXISTS membership.pricing_scenarios (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    data JSONB NOT NULL,
    created_at TIMESTAMPTZ DEFAULT now(),
    updated_at TIMESTAMPTZ DEFAULT now()
);

-- Scenario Schedule Studio (Membership Analytics / Boundary Studio): simulated
-- per-stop schedules attached to a boundary scenario, so a scenario's regions,
-- pathway, financials, and schedule save/load/report as one project. `data`
-- deliberately mirrors schedule_builder.schedules.data (meet/days/sessions/
-- events) 1:1 so a simulated stop schedule can be copied into
-- schedule_builder.schedules with no transformation if it's ever promoted
-- from a what-if scenario into a real working schedule.
CREATE TABLE IF NOT EXISTS membership.scenario_schedules (
    id                    TEXT PRIMARY KEY,
    boundary_scenario_id  TEXT NOT NULL REFERENCES membership.boundary_scenarios(id) ON DELETE CASCADE,
    stop_name             TEXT NOT NULL,
    name                  TEXT NOT NULL,
    data                  JSONB NOT NULL,
    created_at            TIMESTAMPTZ DEFAULT now(),
    updated_at            TIMESTAMPTZ DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_scenario_schedules_scenario ON membership.scenario_schedules(boundary_scenario_id);

-- Accounting same-period membership sales ledger (source: accountant xlsx, Dec-Jun windows)
CREATE TABLE IF NOT EXISTS membership.sales_ledger (
    year INT NOT NULL,
    month INT NOT NULL,
    item TEXT NOT NULL,
    cnt INT NOT NULL,
    total NUMERIC(12,2),
    PRIMARY KEY (year, month, item)
);

-- ── hp_models schema ──────────────────────────────────────────────
-- The three High Performance models (scoring environment, domestic -> World
-- conversion, age progression). Tables are OWNED and rebuilt nightly by
-- db/scripts/build_hp_models.py (hp-models.yml); the method is stored in
-- hp_models.method next to the numbers. Only the schema is created here.
CREATE SCHEMA IF NOT EXISTS hp_models;

-- ── analytics schema ──────────────────────────────────────────────
-- Materialized analytics for the Athlete Evaluation app. Tables are
-- OWNED and rebuilt by db/scripts/build_analytics.py (daily via
-- analytics-refresh.yml, safe to re-run while the dive-sheet scraper
-- back-fills toward 2015). Only the schema itself is created here.
CREATE SCHEMA IF NOT EXISTS analytics;


-- Dive Live crawl state (MODE=queue in db/scripts/sm_scrape.py). Same
-- done/attempts/note shape as the DiveMeets registry so the two pipelines are
-- read the same way.
ALTER TABLE scoresandmore.meets ADD COLUMN IF NOT EXISTS results_done boolean NOT NULL DEFAULT false;
ALTER TABLE scoresandmore.meets ADD COLUMN IF NOT EXISTS results_note text;
ALTER TABLE scoresandmore.meets ADD COLUMN IF NOT EXISTS results_attempts integer NOT NULL DEFAULT 0;
ALTER TABLE scoresandmore.meets ADD COLUMN IF NOT EXISTS results_crawled_at timestamptz;
CREATE INDEX IF NOT EXISTS sm_meets_queue ON scoresandmore.meets(results_done, start_date);


-- ---------------------------------------------------------------------------
-- Version history. This table was created ad hoc outside the schema and was
-- never declared here, so a rebuilt database would not have had it and version
-- history would have failed silently. Declared now, matching the live shape.
CREATE TABLE IF NOT EXISTS schedule_builder.schedule_versions (
    id          BIGSERIAL PRIMARY KEY,
    schedule_id TEXT,
    label       TEXT,
    data        JSONB,
    created_at  TIMESTAMPTZ DEFAULT now()
);
-- CREATE TABLE IF NOT EXISTS silently no-ops on a table that already exists, so
-- columns are guarded individually or drift goes unnoticed.
ALTER TABLE schedule_builder.schedule_versions ADD COLUMN IF NOT EXISTS schedule_id TEXT;
ALTER TABLE schedule_builder.schedule_versions ADD COLUMN IF NOT EXISTS label       TEXT;
ALTER TABLE schedule_builder.schedule_versions ADD COLUMN IF NOT EXISTS data        JSONB;
ALTER TABLE schedule_builder.schedule_versions ADD COLUMN IF NOT EXISTS created_at  TIMESTAMPTZ DEFAULT now();
-- Every read is "this schedule's versions, newest first".
CREATE INDEX IF NOT EXISTS schedule_versions_by_schedule
    ON schedule_builder.schedule_versions(schedule_id, created_at DESC);

-- ---------------------------------------------------------------------------
-- Live run sheet: what ACTUALLY happened, kept OUT of the schedule blob.
--
-- Actuals used to live inside schedules.data as data->'live'. That meant every
-- tap on the deck rewrote and republished the entire published schedule, so a
-- device holding an older copy could overwrite newer plan edits made elsewhere.
-- Recording reality and authoring the plan are different jobs with different
-- edit patterns and they now have different rows.
CREATE TABLE IF NOT EXISTS schedule_builder.run_sheets (
    schedule_id TEXT PRIMARY KEY,
    data        JSONB NOT NULL DEFAULT '{}'::jsonb,
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- One-time backfill of anything already recorded inside a schedule blob.
-- ON CONFLICT DO NOTHING makes it safe to re-run on every migration: once a
-- run sheet row exists it is the source of truth and is never overwritten from
-- the (now frozen) copy in the blob.
INSERT INTO schedule_builder.run_sheets(schedule_id, data, updated_at)
SELECT id, data->'live', now()
  FROM schedule_builder.schedules
 WHERE data ? 'live'
   AND jsonb_typeof(data->'live') = 'object'
ON CONFLICT (schedule_id) DO NOTHING;

-- ---------------------------------------------------------------------------
-- Scoped-role grants. usad_app is the browser-facing read role shipped in
-- data/config.js, so this list is effectively public: only public competition
-- data goes here. The membership schema is deliberately absent (PII policy).
-- Without this, every new table added above is invisible to the apps until
-- someone remembers to grant it by hand.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'usad_app') THEN
    GRANT USAGE ON SCHEMA divemeets, scoresandmore TO usad_app;
    GRANT SELECT ON ALL TABLES IN SCHEMA divemeets    TO usad_app;
    GRANT SELECT ON ALL TABLES IN SCHEMA scoresandmore TO usad_app;
    ALTER DEFAULT PRIVILEGES IN SCHEMA divemeets
      GRANT SELECT ON TABLES TO usad_app;
    ALTER DEFAULT PRIVILEGES IN SCHEMA scoresandmore
      GRANT SELECT ON TABLES TO usad_app;
    -- core + analytics are what the Athlete Evaluation app actually reads.
    -- These grants were applied by hand once and were silently lost, because
    -- build_analytics.py DROPs and recreates every analytics table on each
    -- daily run and a dropped table takes its ACL with it. The ALTER DEFAULT
    -- PRIVILEGES line below is the durable fix: tables created by this same
    -- migration role in analytics inherit SELECT automatically, so a rebuild
    -- can no longer lock the browser role out.
    GRANT USAGE ON SCHEMA core, analytics, hp_models TO usad_app;
    GRANT SELECT ON ALL TABLES IN SCHEMA core      TO usad_app;
    GRANT SELECT ON ALL TABLES IN SCHEMA analytics TO usad_app;
    GRANT SELECT ON ALL TABLES IN SCHEMA hp_models TO usad_app;
    ALTER DEFAULT PRIVILEGES IN SCHEMA hp_models
      GRANT SELECT ON TABLES TO usad_app;
    ALTER DEFAULT PRIVILEGES IN SCHEMA core
      GRANT SELECT ON TABLES TO usad_app;
    ALTER DEFAULT PRIVILEGES IN SCHEMA analytics
      GRANT SELECT ON TABLES TO usad_app;
    -- Schedule Builder is READ-WRITE from the browser, unlike the crawl schemas
    -- above. These grants existed only because someone applied them by hand; a
    -- rebuilt database would have had the tables and no access to them.
    GRANT USAGE ON SCHEMA schedule_builder TO usad_app;
    GRANT SELECT, INSERT, UPDATE, DELETE ON
      schedule_builder.schedules,
      schedule_builder.presence,
      schedule_builder.schedule_versions,
      schedule_builder.run_sheets
      TO usad_app;
    GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA schedule_builder TO usad_app;
    -- NOTE: usad_app deliberately has no CREATE on this schema. Tables are the
    -- migration's job. Client code must never try to create one.
    ALTER DEFAULT PRIVILEGES IN SCHEMA schedule_builder
      GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO usad_app;

    -- Membership Analytics. This schema had NO grant block at all: access to
    -- membership.boundary_scenarios and membership.sales_ledger existed only
    -- because someone ran the GRANTs by hand once. membership.pricing_scenarios
    -- is created above in this same file and never got one, so Pricing Studio
    -- fails in the browser with 'permission denied for table
    -- pricing_scenarios' (SQLSTATE 42501) the moment anyone saves or loads a
    -- scenario. Confirmed by attempting the read as usad_app, not by reading a
    -- privilege function — has_table_privilege reports false for
    -- membership.members here even though that table reads fine.
    GRANT USAGE ON SCHEMA membership TO usad_app;
    GRANT SELECT ON ALL TABLES IN SCHEMA membership TO usad_app;

    -- ---- PII column scoping (must follow the blanket GRANT above) ---------
    -- The GRANT above is TABLE-level, so it hands usad_app every column of
    -- membership.members -- including first_name, last_name, birth_date, city
    -- and zip. usad_app's credential ships in data/config.js on a PUBLIC repo,
    -- so that exposed name + DOB + ZIP for 10,573 minors to anyone who read it.
    -- membership.member_gender.match_name is the same class of exposure
    -- (3,045 full names keyed to member_id) and no app code reads it.
    --
    -- This must live HERE, not be run by hand: neon-migrate.yml reruns this
    -- file on every push to main, so a console-only REVOKE gets silently
    -- undone by the next deploy.
    --
    -- Safe by design: ma-app.js:142 is the only browser query that reads
    -- names, its own comment states the role "cannot read those by design",
    -- and it already .catch()es to an empty roster. INSERT is a separate
    -- privilege, so ma-import.js can still write names it cannot read back.
    REVOKE SELECT ON membership.members FROM usad_app;
    GRANT SELECT (
      member_id, membership_year, membership_type, birth_date,
      club, association, state, city, zip5, country,
      start_date, exp_date, member_status, loaded_at
    ) ON membership.members TO usad_app;
    -- withheld: first_name, last_name, zip (raw ZIP+4; no query reads it)

    REVOKE SELECT ON membership.member_gender FROM usad_app;
    GRANT SELECT (
      member_id, gender, source, derived_at
    ) ON membership.member_gender TO usad_app;
    -- withheld: match_name
    -- Scenario tables are saved from the browser; the rest is read-only.
    -- scenario_schedules added alongside its parent boundary_scenarios/
    -- pricing_scenarios so Scenario Schedule Studio can save without a
    -- separate hand-run GRANT (the exact bug that silently broke Pricing
    -- Studio saves before this list existed).
    -- membership.pathways is the saved-pathway library Boundary Studio writes
    -- from the browser ("Save this pathway"). It was created above but never
    -- listed here, so every save failed with 42501 in the browser.
    GRANT INSERT, UPDATE, DELETE ON
      membership.boundary_scenarios,
      membership.pricing_scenarios,
      membership.scenario_schedules,
      membership.schedule_templates,
      membership.pathways,
      membership.report_definitions,
      membership.boundary_maps
      TO usad_app;
    GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA membership TO usad_app;
    -- The default privilege is what stops this recurring: a table added later
    -- is readable without anyone remembering to come back here.
    ALTER DEFAULT PRIVILEGES IN SCHEMA membership
      GRANT SELECT ON TABLES TO usad_app;

    -- Season Calendar, same reasoning.
    GRANT USAGE ON SCHEMA season_calendar TO usad_app;
    GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA season_calendar TO usad_app;
    GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA season_calendar TO usad_app;
    ALTER DEFAULT PRIVILEGES IN SCHEMA season_calendar
      GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO usad_app;
  END IF;
END $$;

-- ---------------------------------------------------------------------------
-- core.dive_skills — the Skills Bank (2026 Rulebook Art. 401.4 / 503.15(d))
-- plus the Group D platform lineup allowance (Art. 302.2(a)(3)).
-- These are NOT rulebook dives; they are scored actions at DD 1.0 used in
-- novice / Future Champions / age-group competition. Catalogued separately so
-- they never contaminate dive-group execution statistics.
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS core.dive_skills (
    code            TEXT PRIMARY KEY,
    stem            TEXT NOT NULL,
    position_code   TEXT,
    skill_name      TEXT NOT NULL,
    rulebook_cite   TEXT,
    platform_only   BOOLEAN DEFAULT false,
    notes           TEXT
);

-- Taxonomy columns on core.dive_sheets. CREATE TABLE IF NOT EXISTS no-ops on an
-- existing table, so these must be explicit ALTERs.
ALTER TABLE core.dive_sheets ADD COLUMN IF NOT EXISTS dive_bucket      TEXT;
ALTER TABLE core.dive_sheets ADD COLUMN IF NOT EXISTS dive_group_code  TEXT;
ALTER TABLE core.dive_sheets ADD COLUMN IF NOT EXISTS dive_group_label TEXT;
ALTER TABLE core.dive_sheets ADD COLUMN IF NOT EXISTS dive_code_norm   TEXT;

CREATE INDEX IF NOT EXISTS idx_ds_bucket ON core.dive_sheets(dive_bucket);
CREATE INDEX IF NOT EXISTS idx_ds_groupcode ON core.dive_sheets(dive_group_code);

-- ---------------------------------------------------------------------------
-- core.nations — IOC nation reference, and nation_code on dive_sheets.
-- team_name arrives as IOC codes from some sources and full English names from
-- others; without this, nation-level analysis splits each country in two.
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS core.nations (
    ioc_code      TEXT PRIMARY KEY,
    nation_name   TEXT NOT NULL,
    dives         INTEGER DEFAULT 0,
    divers        INTEGER DEFAULT 0,
    first_year    INTEGER,
    last_year     INTEGER
);

ALTER TABLE core.dive_sheets ADD COLUMN IF NOT EXISTS nation_code TEXT;
CREATE INDEX IF NOT EXISTS idx_ds_nation ON core.dive_sheets(nation_code);

-- Values that look like nations but could not be resolved, kept for review
-- rather than silently guessed.
CREATE TABLE IF NOT EXISTS core.nation_unresolved (
    team_name   TEXT PRIMARY KEY,
    reason      TEXT,
    dives       INTEGER,
    divers      INTEGER,
    seen_at     TIMESTAMPTZ DEFAULT now()
);

-- Grants for the browser role on the tables added with the dive taxonomy and
-- nation normalization. schema.sql grants per-schema elsewhere, but tables
-- created after those blocks need an explicit pass or the app role cannot read.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'usad_app') THEN
    GRANT SELECT ON core.dive_skills        TO usad_app;
    GRANT SELECT ON core.nations            TO usad_app;
    GRANT SELECT ON core.nation_unresolved  TO usad_app;
  END IF;
END $$;

-- Columns that exist in the database but were not declared above.
ALTER TABLE core.result_phases ADD COLUMN IF NOT EXISTS diver2_id TEXT;
ALTER TABLE core.result_phases ADD COLUMN IF NOT EXISTS diver2_name TEXT;
ALTER TABLE core.result_phases ADD COLUMN IF NOT EXISTS team2_name TEXT;
ALTER TABLE season_calendar.calendar ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ;

-- Client-side error monitoring (shared/usad-error-log.js). No app had any way
-- to know a staff member hit a JS error in production unless they happened to
-- mention it. INSERT-only for usad_app -- a browser can report an error but
-- cannot read what other sessions have reported, matching the existing
-- minimal-privilege pattern for this role rather than granting SELECT by default.
CREATE TABLE IF NOT EXISTS app_meta.client_errors (
    id          BIGSERIAL PRIMARY KEY,
    app         TEXT NOT NULL,
    message     TEXT NOT NULL,
    source      TEXT,
    line        INTEGER,
    col         INTEGER,
    stack       TEXT,
    url         TEXT,
    user_agent  TEXT,
    occurred_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_client_errors_occurred ON app_meta.client_errors(occurred_at);
CREATE INDEX IF NOT EXISTS idx_client_errors_app ON app_meta.client_errors(app);

-- ---------------------------------------------------------------------------
-- Selection-integrity ledger. arbitration-precedent.md is explicit about what
-- survives a Section 9 challenge: a number is only defensible if the exact
-- inputs on the decision date can be reconstructed. Nothing in this system
-- currently does that -- every analysis this season has lived in a chat
-- transcript or a screenshot. This table is the fix: an append-only record of
-- what a scenario looked like and what it projected, at the moment someone
-- saved it. Not a report -- a permanent, timestamped, un-editable log.
--
-- INSERT and SELECT only, deliberately. No UPDATE, no DELETE granted to the
-- browser role -- a record that could be edited after the fact is not a
-- record. This does not make the table tamper-proof against someone with
-- owner-level DB access; it does make it tamper-resistant against every
-- ordinary path the app itself offers, which is the same bar client_errors
-- already sets for itself above.
CREATE TABLE IF NOT EXISTS app_meta.decision_ledger (
    id          BIGSERIAL PRIMARY KEY,
    app         TEXT NOT NULL,             -- 'boundary_studio', 'criteria_simulator', etc.
    kind        TEXT NOT NULL,             -- 'scenario_save', 'criteria_publish', ...
    ref_id      TEXT,                      -- the scenario/criteria id this snapshot belongs to
    label       TEXT,                      -- human name at the time (names can be renamed later)
    inputs      JSONB NOT NULL,            -- exact scenario data (assign/levels/routing/fees) as saved
    outputs     JSONB,                     -- computed summary at save time (field sizes, sanity flags)
    recorded_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_decision_ledger_ref  ON app_meta.decision_ledger(app, ref_id, recorded_at);
CREATE INDEX IF NOT EXISTS idx_decision_ledger_kind ON app_meta.decision_ledger(kind, recorded_at);

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'usad_app') THEN
    GRANT USAGE ON SCHEMA app_meta TO usad_app;
    GRANT INSERT ON app_meta.client_errors TO usad_app;
    GRANT USAGE ON SEQUENCE app_meta.client_errors_id_seq TO usad_app;
    GRANT INSERT, SELECT ON app_meta.decision_ledger TO usad_app;
    GRANT USAGE, SELECT ON SEQUENCE app_meta.decision_ledger_id_seq TO usad_app;
  END IF;
END $$;

-- ---------------------------------------------------------------------------
-- junior_results / hp_analytics: usad_app has been reading these schemas in
-- production with NO grant anywhere in this file -- confirmed by direct query,
-- not by has_table_privilege (unreliable on this setup, see membership above).
-- Someone applied it by hand at the console at some point. That is exactly the
-- membership.boundary_scenarios / pricing_scenarios failure mode this file
-- exists to prevent: a hand-applied grant has no record, survives until the
-- next full schema.sql rebuild, and then silently breaks Junior Results Audit
-- and Schedule Builder's athlete-load pre-fill with no error a person would
-- see coming. Names in junior_results are already public competition results
-- (published on DiveMeets, announced at meets), so this is not the PII class
-- membership.members required column-scoping for.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'usad_app') THEN
    GRANT USAGE ON SCHEMA junior_results, hp_analytics TO usad_app;
    GRANT SELECT ON ALL TABLES IN SCHEMA junior_results TO usad_app;
    GRANT SELECT ON ALL TABLES IN SCHEMA hp_analytics   TO usad_app;
    -- schedule-builder-export.js republishes this table wholesale on each
    -- publish (see its own column comment) -- the one table in this schema
    -- the browser actually writes, not just reads.
    GRANT INSERT, UPDATE, DELETE ON junior_results.projected_nationals_field TO usad_app;
    GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA junior_results, hp_analytics TO usad_app;
    ALTER DEFAULT PRIVILEGES IN SCHEMA junior_results
      GRANT SELECT ON TABLES TO usad_app;
    ALTER DEFAULT PRIVILEGES IN SCHEMA hp_analytics
      GRANT SELECT ON TABLES TO usad_app;
  END IF;
END $$;

-- ============================================================================
-- BOUNDARY STUDIO EXTERNAL SHARE (added 2026-09-17)
-- ----------------------------------------------------------------------------
-- A passcode-gated copy of Boundary Studio runs on the Vercel deployment for a
-- small outside group. They must be able to open every current proposal, save
-- and copy their own, and use the full tool -- while Mike's proposals stay
-- untouchable and nothing outside Boundary Studio is reachable.
--
-- Enforcement is in the database, not the proxy: row-level security keyed on a
-- per-request setting (app.owner) that the serverless proxy sets inside the
-- same transaction from the validated share token. A row with owner IS NULL
-- is staff work and can only be changed by usad_app. Share users can read
-- everything, insert rows (the trigger stamps their owner and name), and edit
-- or delete only rows carrying their own owner.
--
-- usad_readonly_share is reused as the share role because its password already
-- lives only in Vercel. Widening it here is safe: the proxy still refuses any
-- write for a junior-scoped token, and RLS bounds what a boundary-scoped one
-- can touch. A dedicated role is the upgrade path once a repo secret exists to
-- hold its password.
-- ============================================================================

ALTER TABLE share_access.tokens ADD COLUMN IF NOT EXISTS scope text NOT NULL DEFAULT 'junior';

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['boundary_scenarios','boundary_maps','pathways','scenario_schedules','report_definitions'] LOOP
    EXECUTE format('ALTER TABLE membership.%I ADD COLUMN IF NOT EXISTS owner text', t);
    EXECUTE format('ALTER TABLE membership.%I ADD COLUMN IF NOT EXISTS saved_by text', t);
  END LOOP;
END $$;

-- Stamp ownership from the request setting. Staff writes (no setting) leave
-- owner NULL. On an upsert's UPDATE branch the row keeps its owner.
CREATE OR REPLACE FUNCTION membership.stamp_share_owner() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE o text := NULLIF(current_setting('app.owner', true), '');
BEGIN
  IF TG_OP = 'INSERT' AND o IS NOT NULL THEN
    NEW.owner := o;
    NEW.saved_by := NULLIF(current_setting('app.saved_by', true), '');
  ELSIF TG_OP = 'UPDATE' THEN
    NEW.owner := OLD.owner;
    IF o IS NOT NULL THEN NEW.saved_by := COALESCE(NULLIF(current_setting('app.saved_by', true), ''), OLD.saved_by); END IF;
  END IF;
  RETURN NEW;
END $$;

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['boundary_scenarios','boundary_maps','pathways','scenario_schedules','report_definitions'] LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS stamp_share_owner ON membership.%I', t);
    EXECUTE format('CREATE TRIGGER stamp_share_owner BEFORE INSERT OR UPDATE ON membership.%I FOR EACH ROW EXECUTE FUNCTION membership.stamp_share_owner()', t);

    EXECUTE format('ALTER TABLE membership.%I ENABLE ROW LEVEL SECURITY', t);
    -- Staff app: unchanged, full access.
    EXECUTE format('DROP POLICY IF EXISTS staff_all ON membership.%I', t);
    EXECUTE format('CREATE POLICY staff_all ON membership.%I FOR ALL TO usad_app USING (true) WITH CHECK (true)', t);
    -- Share role: read everything; write only its own rows; never a NULL-owner row.
    EXECUTE format('DROP POLICY IF EXISTS share_read ON membership.%I', t);
    EXECUTE format('CREATE POLICY share_read ON membership.%I FOR SELECT TO usad_readonly_share USING (true)', t);
    EXECUTE format('DROP POLICY IF EXISTS share_insert ON membership.%I', t);
    EXECUTE format('CREATE POLICY share_insert ON membership.%I FOR INSERT TO usad_readonly_share WITH CHECK (NULLIF(current_setting(''app.owner'', true), '''') IS NOT NULL)', t);
    EXECUTE format('DROP POLICY IF EXISTS share_update ON membership.%I', t);
    EXECUTE format('CREATE POLICY share_update ON membership.%I FOR UPDATE TO usad_readonly_share USING (owner IS NOT NULL AND owner = current_setting(''app.owner'', true)) WITH CHECK (owner IS NOT NULL AND owner = current_setting(''app.owner'', true))', t);
    EXECUTE format('DROP POLICY IF EXISTS share_delete ON membership.%I', t);
    EXECUTE format('CREATE POLICY share_delete ON membership.%I FOR DELETE TO usad_readonly_share USING (owner IS NOT NULL AND owner = current_setting(''app.owner'', true))', t);
  END LOOP;
END $$;

-- Grants the share role needs for Boundary Studio to run. Pricing Studio is
-- hidden on the share, so membership.members and pricing_scenarios stay denied.
GRANT USAGE ON SCHEMA membership, share_access TO usad_readonly_share;
GRANT SELECT, INSERT, UPDATE, DELETE ON membership.boundary_scenarios, membership.boundary_maps,
  membership.pathways, membership.scenario_schedules, membership.report_definitions TO usad_readonly_share;
GRANT SELECT ON membership.schedule_templates TO usad_readonly_share;
GRANT SELECT, UPDATE ON share_access.tokens TO usad_readonly_share;

-- ============================================================================
-- NCAA Diving Region Studio (ncaa-region-studio/). Saved region maps for the
-- NCAA Division I zone realignment tool. Its own schema, so nothing NCAA sits
-- beside USA Diving membership data. One row per saved map: `data` holds the
-- five region names, the state-to-region assignment and any single-school
-- overrides. The page is opened by link by people outside USA Diving staff
-- and reads and writes this table as usad_app, the same way Boundary Studio
-- saves to membership.boundary_maps. That role gets this one table and
-- nothing else in the schema.
-- ============================================================================
CREATE SCHEMA IF NOT EXISTS ncaa;

CREATE TABLE IF NOT EXISTS ncaa.region_maps (
    id          TEXT PRIMARY KEY,
    name        TEXT NOT NULL,
    data        JSONB NOT NULL,
    saved_by    TEXT,
    created_at  TIMESTAMPTZ DEFAULT now(),
    updated_at  TIMESTAMPTZ DEFAULT now()
);

-- Keep the version a save replaces, and mark removed maps instead of
-- deleting them, so either can be brought back from the page.
ALTER TABLE ncaa.region_maps ADD COLUMN IF NOT EXISTS prev            JSONB;
ALTER TABLE ncaa.region_maps ADD COLUMN IF NOT EXISTS prev_name       TEXT;
ALTER TABLE ncaa.region_maps ADD COLUMN IF NOT EXISTS prev_saved_by   TEXT;
ALTER TABLE ncaa.region_maps ADD COLUMN IF NOT EXISTS prev_updated_at TIMESTAMPTZ;
ALTER TABLE ncaa.region_maps ADD COLUMN IF NOT EXISTS deleted_at      TIMESTAMPTZ;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'usad_app') THEN
    GRANT USAGE ON SCHEMA ncaa TO usad_app;
    GRANT SELECT, INSERT, UPDATE, DELETE ON ncaa.region_maps TO usad_app;
  END IF;
END $$;

-- ============================================================================
-- hp_results — staff corrections for the Meet Results workspace (meet-results/)
--
-- Official results stay exactly as DiveMeets published them in core.result_phases.
-- These tables hold the rare staff corrections layered on top, each with who
-- made it, when and why, so any list built from them can be re-checked:
--   athlete_status      one row per athlete: citizenship as confirmed by staff
--                       ('us' or 'not_eligible'). No row = not verified.
--   result_corrections  one row per result a staff member says DiveMeets got
--                       wrong, e.g. a U.S. diver printed as an exhibition entry.
--                       removed_at marks a correction taken back (never deleted).
--   manual_results      results typed or pasted in by staff for meets not yet
--                       scraped. Shown as "entered by hand" until a scraped copy
--                       exists.
-- usad_app (the browser role) gets these three tables and nothing else here.
-- ============================================================================
CREATE SCHEMA IF NOT EXISTS hp_results;

CREATE TABLE IF NOT EXISTS hp_results.athlete_status (
    diver_id     TEXT PRIMARY KEY,
    diver_name   TEXT,
    citizenship  TEXT NOT NULL CHECK (citizenship IN ('us','not_eligible')),
    note         TEXT,
    changed_by   TEXT,
    changed_at   TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE IF NOT EXISTS hp_results.result_corrections (
    id            BIGSERIAL PRIMARY KEY,
    meet_id       TEXT NOT NULL,
    event_id      TEXT NOT NULL,
    result_set_id TEXT NOT NULL,
    diver_id      TEXT NOT NULL,
    diver_name    TEXT,
    correction    TEXT NOT NULL CHECK (correction IN ('counts_as_placed')),
    note          TEXT,
    changed_by    TEXT,
    changed_at    TIMESTAMPTZ DEFAULT now(),
    removed_at    TIMESTAMPTZ,
    removed_by    TEXT
);
CREATE INDEX IF NOT EXISTS idx_hpr_corr_meet ON hp_results.result_corrections(meet_id);

CREATE TABLE IF NOT EXISTS hp_results.manual_results (
    id            BIGSERIAL PRIMARY KEY,
    meet_name     TEXT NOT NULL,
    meet_year     SMALLINT NOT NULL,
    event_name    TEXT NOT NULL,
    round_label   TEXT NOT NULL,
    round_order   SMALLINT NOT NULL DEFAULT 1,
    place         TEXT,
    diver_name    TEXT NOT NULL,
    team_name     TEXT,
    round_score   NUMERIC(10,2),
    dd            NUMERIC(8,3),
    total_score   NUMERIC(10,2),
    source_note   TEXT,
    entered_by    TEXT,
    entered_at    TIMESTAMPTZ DEFAULT now(),
    removed_at    TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_hpr_manual_meet ON hp_results.manual_results(meet_name, meet_year);

-- Dive-by-dive detail for hand-entered meets (from a DiveMeets "Event Detailed Results" PDF):
-- one row per dive, with each judge's award as printed.
CREATE TABLE IF NOT EXISTS hp_results.manual_dives (
    id            BIGSERIAL PRIMARY KEY,
    meet_name     TEXT NOT NULL,
    meet_year     SMALLINT NOT NULL,
    event_name    TEXT NOT NULL,
    round_label   TEXT NOT NULL,
    diver_name    TEXT NOT NULL,
    dive_order    SMALLINT NOT NULL,
    dive_number   TEXT NOT NULL,
    height        TEXT,
    dd            NUMERIC(4,2),
    judges        TEXT,
    net_score     NUMERIC(8,2),
    score         NUMERIC(8,2),
    running_total NUMERIC(10,2),
    optional_voluntary TEXT,
    source_note   TEXT,
    entered_by    TEXT,
    entered_at    TIMESTAMPTZ DEFAULT now(),
    removed_at    TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_hpr_mdives_meet ON hp_results.manual_dives(meet_name, meet_year);

-- Selection list history: a dated copy of each selection list whenever it changes, with what changed.
-- Written by Team Selection when the list it computes differs from the last copy on file.
CREATE TABLE IF NOT EXISTS hp_results.list_snapshots (
    id          BIGSERIAL PRIMARY KEY,
    list_key    TEXT NOT NULL,            -- e.g. 'la28_trials'
    list_hash   TEXT NOT NULL,
    content     JSONB NOT NULL,           -- { event label: [ { names, ids, meets: {meet: position} } ] }
    changes     JSONB,                    -- [ { event, added: [...], removed: [...] } ] against the previous copy
    basis       TEXT,                     -- meets and status the list was computed from
    created_at  TIMESTAMPTZ DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_hpr_snap_key ON hp_results.list_snapshots(list_key, created_at DESC);

-- Change log: every citizenship change, kept even when the setting is later changed or cleared.
CREATE TABLE IF NOT EXISTS hp_results.change_log (
    id          BIGSERIAL PRIMARY KEY,
    table_name  TEXT NOT NULL,
    action      TEXT NOT NULL,
    diver_id    TEXT,
    diver_name  TEXT,
    old_value   TEXT,
    new_value   TEXT,
    note        TEXT,
    changed_by  TEXT,
    changed_at  TIMESTAMPTZ DEFAULT now()
);
CREATE OR REPLACE FUNCTION hp_results.log_athlete_status() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = hp_results, pg_temp AS $fn$
BEGIN
  IF TG_OP = 'DELETE' THEN
    INSERT INTO hp_results.change_log (table_name, action, diver_id, diver_name, old_value, new_value, note, changed_by)
    VALUES ('athlete_status', 'clear', OLD.diver_id, OLD.diver_name, OLD.citizenship, NULL, NULL, NULL);
    RETURN OLD;
  END IF;
  INSERT INTO hp_results.change_log (table_name, action, diver_id, diver_name, old_value, new_value, note, changed_by)
  VALUES ('athlete_status', lower(TG_OP), NEW.diver_id, NEW.diver_name, CASE WHEN TG_OP = 'UPDATE' THEN OLD.citizenship END, NEW.citizenship, NEW.note, NEW.changed_by);
  RETURN NEW;
END $fn$;
DROP TRIGGER IF EXISTS trg_hpr_athlete_status_log ON hp_results.athlete_status;
CREATE TRIGGER trg_hpr_athlete_status_log AFTER INSERT OR UPDATE OR DELETE ON hp_results.athlete_status
  FOR EACH ROW EXECUTE FUNCTION hp_results.log_athlete_status();

-- Meet status: staff mark a meet "not complete yet" while results are still coming in.
-- Keyed by meet name + year so it covers scraped and hand-entered meets alike.
CREATE TABLE IF NOT EXISTS hp_results.meet_status (
    meet_name    TEXT NOT NULL,
    meet_year    SMALLINT NOT NULL,
    status       TEXT NOT NULL CHECK (status IN ('in_progress','complete')),
    note         TEXT,
    changed_by   TEXT,
    changed_at   TIMESTAMPTZ DEFAULT now(),
    PRIMARY KEY (meet_name, meet_year)
);

-- Synchro partners. Before Aug 2026 the DiveMeets scrape kept only the first diver of a
-- synchro pair (core.result_phases.diver2_name is null). The partner is read back from the
-- published results in core.event_results, which list both divers of a pair with the same
-- place and score; a staff confirmation in hp_results.synchro_partners overrides that.
-- One staff row per lead diver per event (it covers every round of the event).
CREATE TABLE IF NOT EXISTS hp_results.synchro_partners (
    id            BIGSERIAL PRIMARY KEY,
    meet_id       TEXT NOT NULL,
    event_id      TEXT NOT NULL,
    diver_id      TEXT NOT NULL,
    diver_name    TEXT,
    partner_name  TEXT NOT NULL,
    partner_id    TEXT,
    partner_team  TEXT,
    note          TEXT,
    changed_by    TEXT,
    changed_at    TIMESTAMPTZ DEFAULT now(),
    removed_at    TIMESTAMPTZ,
    removed_by    TEXT
);
CREATE INDEX IF NOT EXISTS idx_hpr_syncp_meet ON hp_results.synchro_partners(meet_id);

-- Partner read from the published results: the lead diver's row in core.event_results (same
-- meet, same score) and exactly one other diver with that event, round, place and score.
-- A round with no match takes the partner from the event's other rounds when there is only one.
CREATE OR REPLACE VIEW hp_results.synchro_partner_auto AS
WITH miss AS (
  SELECT p.meet_id::text AS meet_id, p.event_id::text AS event_id, p.result_set_id::text AS result_set_id,
         p.diver_id::text AS diver_id, p.posted_score::numeric AS posted_score
    FROM core.result_phases p
   WHERE p.is_synchronized AND p.diver2_name IS NULL AND p.diver_name NOT LIKE '%/%'),
m AS (
  SELECT mi.meet_id, mi.event_id, mi.result_set_id, mi.diver_id, pa.diver_id_dm AS partner_id,
         trim(coalesce(pa.diver_first, '') || ' ' || coalesce(pa.diver_last, '')) AS partner_name, pa.team_name AS partner_team,
         count(*) OVER (PARTITION BY mi.meet_id, mi.event_id, mi.result_set_id, mi.diver_id) AS k
    FROM miss mi
    JOIN core.event_results l ON l.meet_id_dm = mi.meet_id AND l.is_synchro AND l.diver_id_dm = mi.diver_id AND l.score = mi.posted_score
    JOIN core.event_results pa ON pa.meet_id_dm = l.meet_id_dm AND pa.is_synchro AND pa.event_name = l.event_name AND pa.round = l.round
                              AND pa.score = l.score AND pa.place IS NOT DISTINCT FROM l.place AND pa.diver_id_dm <> l.diver_id_dm),
u AS (SELECT * FROM m WHERE k = 1),
ev AS (
  SELECT meet_id, event_id, diver_id, min(partner_id) AS partner_id, min(partner_name) AS partner_name, min(partner_team) AS partner_team
    FROM u GROUP BY 1, 2, 3 HAVING count(DISTINCT partner_name) = 1)
SELECT meet_id, event_id, result_set_id, diver_id, partner_id, partner_name, partner_team, 'published'::text AS how FROM u
UNION ALL
SELECT mi.meet_id, mi.event_id, mi.result_set_id, mi.diver_id, ev.partner_id, ev.partner_name, ev.partner_team, 'other_round'
  FROM miss mi JOIN ev USING (meet_id, event_id, diver_id)
 WHERE NOT EXISTS (SELECT 1 FROM u WHERE u.meet_id = mi.meet_id AND u.event_id = mi.event_id AND u.result_set_id = mi.result_set_id AND u.diver_id = mi.diver_id);

-- The partner to show: a staff confirmation first, else the published-results match.
CREATE OR REPLACE VIEW hp_results.synchro_partner_resolved AS
SELECT p.meet_id::text AS meet_id, p.event_id::text AS event_id, p.result_set_id::text AS result_set_id, p.diver_id::text AS diver_id,
       coalesce(s.partner_name, a.partner_name) AS partner_name, coalesce(s.partner_id, a.partner_id) AS partner_id,
       coalesce(s.partner_team, a.partner_team) AS partner_team,
       CASE WHEN s.id IS NOT NULL THEN 'staff' ELSE a.how END AS how, s.changed_at, s.note
  FROM core.result_phases p
  LEFT JOIN hp_results.synchro_partners s ON s.removed_at IS NULL AND s.meet_id = p.meet_id::text AND s.event_id = p.event_id::text AND s.diver_id = p.diver_id::text
  LEFT JOIN hp_results.synchro_partner_auto a ON a.meet_id = p.meet_id::text AND a.event_id = p.event_id::text AND a.result_set_id = p.result_set_id::text AND a.diver_id = p.diver_id::text
 WHERE p.is_synchronized AND p.diver2_name IS NULL AND p.diver_name NOT LIKE '%/%' AND (s.id IS NOT NULL OR a.partner_name IS NOT NULL);

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'usad_app') THEN
    GRANT USAGE ON SCHEMA hp_results TO usad_app;
    GRANT SELECT, INSERT, UPDATE ON hp_results.athlete_status, hp_results.result_corrections, hp_results.manual_results, hp_results.meet_status, hp_results.manual_dives TO usad_app;
    GRANT SELECT, INSERT ON hp_results.list_snapshots TO usad_app;
    GRANT SELECT ON hp_results.change_log TO usad_app;
    GRANT DELETE ON hp_results.athlete_status TO usad_app;
    GRANT SELECT, INSERT, UPDATE ON hp_results.synchro_partners TO usad_app;
    GRANT SELECT ON hp_results.synchro_partner_auto, hp_results.synchro_partner_resolved TO usad_app;
    GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA hp_results TO usad_app;
  END IF;
END $$;
