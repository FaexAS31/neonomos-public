-- CreateTable: arguments within a case (expediente)
CREATE TABLE case_arguments (
  id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::TEXT,
  case_id TEXT NOT NULL REFERENCES expedientes(id) ON DELETE CASCADE,
  title VARCHAR(300) NOT NULL,
  argument_type VARCHAR(30) NOT NULL DEFAULT 'claim',
  position INT NOT NULL DEFAULT 0,
  content TEXT NOT NULL DEFAULT '',
  status VARCHAR(20) NOT NULL DEFAULT 'draft',
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_case_arguments_case ON case_arguments(case_id, position);

-- CreateTable: sources backing an argument
CREATE TABLE argument_sources (
  id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::TEXT,
  argument_id TEXT NOT NULL REFERENCES case_arguments(id) ON DELETE CASCADE,
  source_type VARCHAR(20) NOT NULL,
  source_id TEXT NOT NULL,
  excerpt TEXT,
  position INT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_argument_sources_argument ON argument_sources(argument_id, position);
