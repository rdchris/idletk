#!/bin/bash

if /usr/bin/pgrep -x 'Google Chrome' >/dev/null; then
    printf '%s\n' 'Quit Google Chrome with Command-Q, then open this launcher again.' >&2
    exit 1
fi

exec /usr/bin/open -a 'Google Chrome' --args --silent-debugger-extension-api
