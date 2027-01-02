FROM adrianmusante/pocketbase:0.44.0@sha256:5ea240681d384d7a36eee02311434f3bd3d48c62d5fcb45ae374edc9a3f73e1d

COPY backend/pb_migrations/ /pocketbase/migrations/
COPY backend/pb_hooks/ /pocketbase/hooks/

RUN mkdir -p /pocketbase/data
