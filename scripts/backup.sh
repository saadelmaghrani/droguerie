#!/bin/sh
# Sauvegarde quotidienne (service « backup » de docker-compose.prod.yml).
#   - base : pg_dump au format « custom » (restauration : pg_restore, voir docs/deployment.md) ;
#   - images : archive tar.gz du dossier des photos.
# Une sauvegarde au démarrage du service, puis chaque jour à BACKUP_HOUR_UTC (UTC : l'heure du Maroc
# n'est pas fiable dans les images Alpine). Les sauvegardes de plus de BACKUP_KEEP_DAYS jours sont supprimées.
set -eu

KEEP_DAYS="${BACKUP_KEEP_DAYS:-14}"
HOUR="${BACKUP_HOUR_UTC:-2}"
DIR=/backups

run_backup() {
  stamp=$(date -u +%Y-%m-%d_%H%M)
  mkdir -p "$DIR"
  # Écriture dans un fichier temporaire puis renommage : jamais de sauvegarde à moitié écrite.
  if pg_dump --format=custom --file="$DIR/.db-$stamp.dump.part" \
    && mv "$DIR/.db-$stamp.dump.part" "$DIR/db-$stamp.dump" \
    && tar -czf "$DIR/.uploads-$stamp.tar.gz.part" -C /uploads . \
    && mv "$DIR/.uploads-$stamp.tar.gz.part" "$DIR/uploads-$stamp.tar.gz"; then
    echo "[backup] OK $stamp ($(du -h "$DIR/db-$stamp.dump" | cut -f1) base, $(du -h "$DIR/uploads-$stamp.tar.gz" | cut -f1) images)"
  else
    echo "[backup] ÉCHEC $stamp" >&2
    rm -f "$DIR"/.*.part
  fi
  find "$DIR" -maxdepth 1 -type f \( -name 'db-*.dump' -o -name 'uploads-*.tar.gz' \) -mtime +"$KEEP_DAYS" -delete
}

seconds_until_next_run() {
  now=$(date -u +%s)
  today=$(date -u +%Y-%m-%d)
  target=$(date -u -d "$today $HOUR:00:00" +%s 2>/dev/null || date -u -D "%Y-%m-%d %H:%M:%S" -d "$today $HOUR:00:00" +%s)
  [ "$target" -le "$now" ] && target=$((target + 86400))
  echo $((target - now))
}

run_backup
while true; do
  wait_s=$(seconds_until_next_run)
  echo "[backup] prochaine sauvegarde dans $((wait_s / 3600)) h $((wait_s % 3600 / 60)) min"
  sleep "$wait_s"
  run_backup
done
