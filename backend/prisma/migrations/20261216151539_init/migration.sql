-- CreateTable
CREATE TABLE "stations" (
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,

    CONSTRAINT "stations_pkey" PRIMARY KEY ("code")
);

-- CreateTable
CREATE TABLE "assets" (
    "id" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "station_code" TEXT NOT NULL,
    "description" TEXT NOT NULL,

    CONSTRAINT "assets_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "users" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "role" TEXT NOT NULL,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- Hand-written: must exist before "faults", whose id default calls nextval('fault_no')
CREATE SEQUENCE IF NOT EXISTS fault_no START 2013;

-- CreateTable
CREATE TABLE "faults" (
    "id" TEXT NOT NULL DEFAULT ('F-'::text || nextval('fault_no'::regclass)),
    "seq" SERIAL NOT NULL,
    "asset_id" TEXT NOT NULL,
    "station_code" TEXT NOT NULL,
    "reported_by" TEXT NOT NULL,
    "assigned_to" TEXT,
    "severity" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'OPEN',
    "description" TEXT NOT NULL,
    "close_reason" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "version" INTEGER NOT NULL DEFAULT 1,

    CONSTRAINT "faults_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "fault_history" (
    "id" SERIAL NOT NULL,
    "fault_id" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "from_status" TEXT,
    "to_status" TEXT NOT NULL,
    "actor_id" TEXT NOT NULL,
    "note" TEXT NOT NULL DEFAULT '',
    "at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "fault_history_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "assets_id_station_code_key" ON "assets"("id", "station_code");

-- CreateIndex
CREATE UNIQUE INDEX "faults_seq_key" ON "faults"("seq");

-- CreateIndex
CREATE INDEX "faults_created_at_seq_idx" ON "faults"("created_at" DESC, "seq" DESC);

-- CreateIndex
CREATE INDEX "faults_status_created_at_seq_idx" ON "faults"("status", "created_at" DESC, "seq" DESC);

-- CreateIndex
CREATE INDEX "faults_station_code_created_at_seq_idx" ON "faults"("station_code", "created_at" DESC, "seq" DESC);

-- CreateIndex
CREATE INDEX "faults_reported_by_created_at_seq_idx" ON "faults"("reported_by", "created_at" DESC, "seq" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "fault_history_fault_id_version_key" ON "fault_history"("fault_id", "version");

-- AddForeignKey
ALTER TABLE "assets" ADD CONSTRAINT "assets_station_code_fkey" FOREIGN KEY ("station_code") REFERENCES "stations"("code") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "faults" ADD CONSTRAINT "faults_asset_id_station_code_fkey" FOREIGN KEY ("asset_id", "station_code") REFERENCES "assets"("id", "station_code") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "faults" ADD CONSTRAINT "faults_reported_by_fkey" FOREIGN KEY ("reported_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "faults" ADD CONSTRAINT "faults_assigned_to_fkey" FOREIGN KEY ("assigned_to") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fault_history" ADD CONSTRAINT "fault_history_fault_id_fkey" FOREIGN KEY ("fault_id") REFERENCES "faults"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fault_history" ADD CONSTRAINT "fault_history_actor_id_fkey" FOREIGN KEY ("actor_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Hand-written: CHECK constraints Prisma cannot express
ALTER TABLE assets ADD CONSTRAINT asset_type_valid CHECK (type IN
  ('LIFT','ESCALATOR','PLATFORM_SCREEN_DOOR','TICKET_GATE','POINT_MACHINE',
   'TRACK_CIRCUIT','CCTV','TRACTION_POWER','PUBLIC_ADDRESS'));
ALTER TABLE users  ADD CONSTRAINT role_valid     CHECK (role IN ('REPORTER','ENGINEER'));
ALTER TABLE faults ADD CONSTRAINT severity_valid CHECK (severity IN ('LOW','MEDIUM','HIGH','CRITICAL'));
ALTER TABLE faults ADD CONSTRAINT status_valid   CHECK (status IN ('OPEN','ASSIGNED','IN_PROGRESS','RESOLVED','CLOSED'));
ALTER TABLE faults ADD CONSTRAINT assignee_or_reason
  CHECK (status = 'OPEN' OR assigned_to IS NOT NULL OR close_reason IS NOT NULL);
ALTER TABLE faults ADD CONSTRAINT description_len
  CHECK (length(btrim(description)) BETWEEN 10 AND 2000);
ALTER TABLE faults ADD CONSTRAINT version_positive CHECK (version >= 1);

-- Hand-written: fault_history is append-only
CREATE FUNCTION history_append_only() RETURNS trigger LANGUAGE plpgsql AS
$$ BEGIN RAISE EXCEPTION 'fault_history is append-only'; END $$;
CREATE TRIGGER no_update_delete BEFORE UPDATE OR DELETE ON fault_history
  FOR EACH ROW EXECUTE FUNCTION history_append_only();
CREATE TRIGGER no_truncate BEFORE TRUNCATE ON fault_history
  FOR EACH STATEMENT EXECUTE FUNCTION history_append_only();
