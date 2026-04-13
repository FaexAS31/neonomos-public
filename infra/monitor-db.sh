#!/bin/bash
# Neonomos — DB health check script
# Install as cron: */5 * * * * /usr/local/bin/monitor-db.sh
#
# Checks: disk usage, PostgreSQL running, connection count, DB size

set -euo pipefail

ALERT_DISK_PERCENT=80
ALERT_CONNECTIONS=80
DB_NAME="neonomos"

# Check disk usage
DISK_USAGE=$(df / | tail -1 | awk '{print $5}' | tr -d '%')
if [ "$DISK_USAGE" -gt "$ALERT_DISK_PERCENT" ]; then
    echo "$(date): ALERT — Disk usage at ${DISK_USAGE}% (threshold: ${ALERT_DISK_PERCENT}%)" >> /var/log/neonomos-alerts.log
fi

# Check PostgreSQL is running
if ! systemctl is-active --quiet postgresql; then
    echo "$(date): ALERT — PostgreSQL is DOWN, attempting restart..." >> /var/log/neonomos-alerts.log
    systemctl restart postgresql
fi

# Check connection count
CONN_COUNT=$(sudo -u postgres psql -t -c "SELECT count(*) FROM pg_stat_activity WHERE datname = '$DB_NAME';" 2>/dev/null | tr -d ' ')
if [ "${CONN_COUNT:-0}" -gt "$ALERT_CONNECTIONS" ]; then
    echo "$(date): ALERT — $CONN_COUNT active connections (threshold: $ALERT_CONNECTIONS)" >> /var/log/neonomos-alerts.log
fi

# Log DB size (for trending)
DB_SIZE=$(sudo -u postgres psql -t -c "SELECT pg_size_pretty(pg_database_size('$DB_NAME'));" 2>/dev/null | tr -d ' ')
echo "$(date): disk=${DISK_USAGE}% connections=${CONN_COUNT:-0} db_size=${DB_SIZE:-unknown}" >> /var/log/neonomos-db-stats.log
