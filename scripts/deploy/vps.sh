#!/usr/bin/env bash
set -Eeuo pipefail
umask 027
export PATH=/opt/cr7-node/bin:/usr/sbin:/usr/bin:/sbin:/bin

base=/srv/cr7
app_env=/etc/cr7/app.env
site=cr7racing.com
repository=Klonong/cr7
github_api="https://api.github.com/repos/$repository"

[[ $EUID == 0 && -f $app_env ]]
exec 9>"$base/.deployment.lock"
flock -n 9 || exit 0

github() {
  curl -fsS --max-time 15 -H 'Accept: application/vnd.github+json' \
    -H 'X-GitHub-Api-Version: 2022-11-28' "$github_api/$1"
}

main_sha() {
  github git/ref/heads/main | python3 -c 'import json,sys; print(json.load(sys.stdin)["object"]["sha"])'
}

as_app() {
  runuser -u cr7 -- env HOME=/var/lib/cr7 NEXT_TELEMETRY_DISABLED=1 \
    NODE_OPTIONS=--max-old-space-size=3072 "$@"
}

requested=$(github 'deployments?environment=production&task=deploy%3Avps&per_page=1' | python3 -c '
import json, sys
deployments = json.load(sys.stdin)
if deployments and deployments[0]["creator"]["login"] == "github-actions[bot]":
    print(deployments[0]["id"], deployments[0]["sha"])
')
[[ -n $requested ]] || exit 0
read -r deployment_id commit <<< "$requested"
[[ $deployment_id =~ ^[0-9]+$ && $commit =~ ^[0-9a-f]{40}$ ]]

previous=$(readlink -e "$base/current")
[[ $previous == "$base/releases/"* ]]
attempt_file="$base/.gha-last-attempt"
if [[ -f $previous/public/deployment-version.txt && $(<"$previous/public/deployment-version.txt") == "$commit" ]] ||
   [[ -f $attempt_file && $(<"$attempt_file") == "$deployment_id" ]]; then
  exit 0
fi
[[ $(main_sha) == "$commit" ]] || exit 0

staging=$(mktemp -d "$base/.gha-staging.XXXXXXXX")
release=''
switched=0

activate_release() {
  ln -sfn -- "$1" "$staging/current"
  mv -Tf -- "$staging/current" "$base/current"
}

finish() {
  local result=$?
  set +e
  if (( result != 0 && switched )); then
    echo 'Health check failed. Restoring the previous release.' >&2
    activate_release "$previous" && systemctl restart cr7.service
  fi
  rm -rf -- "$staging"
  if (( result != 0 )) && [[ -n $release && $(readlink -e "$base/current") != "$release" ]]; then
    rm -rf -- "$release"
  fi
  exit "$result"
}
trap finish EXIT
trap 'exit 143' TERM

printf '%s\n' "$deployment_id" > "$staging/attempt"
mv -Tf -- "$staging/attempt" "$attempt_file"
release=$(mktemp -d "$base/releases/gha-${commit:0:7}-XXXXXXXX")
chown cr7:cr7 "$release"
chmod 0755 "$release"
echo "Building GitHub deployment $deployment_id for $commit."
curl -fsSL --retry 2 --max-time 90 "https://codeload.github.com/$repository/tar.gz/$commit" -o "$staging/source.tar.gz"
as_app tar -xzf - --strip-components=1 --no-same-owner -C "$release" < "$staging/source.tar.gz"

reuse_dependencies=0
if [[ -d $previous/node_modules ]] &&
  cmp -s "$previous/package.json" "$release/package.json" &&
  cmp -s "$previous/package-lock.json" "$release/package-lock.json"; then
  as_app cp -a --reflink=auto "$previous/node_modules" "$release/"
  reuse_dependencies=1
fi
printf '%s\n' "$commit" | as_app tee "$release/public/deployment-version.txt" >/dev/null
ln -sT -- "$app_env" "$release/.env"

cd "$release"
if (( ! reuse_dependencies )); then
  as_app npm ci --include=dev --no-audit --no-fund
fi
as_app ./node_modules/.bin/prisma migrate status
as_app npm run build

[[ $(readlink -e "$base/current") == "$previous" ]]
confirmed_main=$(main_sha)
if [[ $confirmed_main != "$commit" ]]; then
  echo 'A newer commit reached main while this release built. Skipping the switch.'
  cd "$base"
  rm -rf -- "$release"
  exit 0
fi
switched=1
activate_release "$release"
systemctl restart cr7.service

origin() {
  curl -fsS --resolve "$site:443:127.0.0.1" --max-time 10 "$@"
}

served_sha=$(origin --retry 10 --retry-all-errors --retry-delay 2 "https://$site/deployment-version.txt?check=$deployment_id")
[[ $served_sha == "$commit" ]]
origin "https://$site/" -o /dev/null
origin "https://$site/api/products" | python3 -c 'import json,sys; assert isinstance(json.load(sys.stdin)["products"], list)'
systemctl is-active --quiet cr7.service
switched=0
echo "Deployed and verified $commit."

# Keep the active and previous release for rollback. Leave manual releases alone.
for candidate in "$base"/releases/gha-*; do
  if [[ -d $candidate && ! -L $candidate && $candidate != "$release" && $candidate != "$previous" ]]; then
    rm -rf -- "$candidate"
  fi
done
