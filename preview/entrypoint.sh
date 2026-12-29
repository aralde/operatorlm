#!/bin/sh
# Runs as the owner of the data folder, whom D-Bus needs in /etc/passwd. Keys go through the OS
# keyring, so this starts one with a password generated on the first run.
set -e
if [ "$(id -u)" = 0 ]; then
  uid=${RUN_AS%:*} gid=${RUN_AS#*:}
  getent group "$gid" > /dev/null || groupadd -g "$gid" preview
  getent passwd "$uid" > /dev/null || useradd -M -u "$uid" -g "$gid" -d "$HOME" preview
  chown "$uid:$gid" "$HOME"
  exec setpriv --reuid "$uid" --regid "$gid" --clear-groups dbus-run-session -- "$0"
fi
umask 077
[ -s "$HOME/keyring-password" ] || head -c 32 /dev/urandom | base64 > "$HOME/keyring-password"
gnome-keyring-daemon --unlock --components=secrets < "$HOME/keyring-password" > /dev/null
exec operatorlm
