#!/usr/bin/env python3
"""Start the UI and the existing disposable B demo; Ctrl+C cleans both process groups."""
import argparse
import os
from pathlib import Path
import shutil
import signal
import socket
import subprocess
import sys
import time
import urllib.request

ROOT = Path(__file__).resolve().parents[1]


def available(port):
    with socket.socket() as sock:
        try:
            sock.bind(('127.0.0.1', port))
        except OSError:
            raise RuntimeError(f'Port {port} is already in use. Stop its server or choose another port.')


def group_exists(group_id):
    try:
        os.killpg(group_id, 0)
        return True
    except ProcessLookupError:
        return False
    except PermissionError:
        # macOS may report EPERM during the tiny interval after a group leader exits.
        # Ask the kernel-backed process table before deciding the group is still alive.
        result = subprocess.run(['ps', '-axo', 'pgid='], capture_output=True, text=True, check=True)
        return any(line.strip() == str(group_id) for line in result.stdout.splitlines())


def stop(process):
    # The launcher can exit before its children. Own the group, not just Popen.poll().
    for sig, grace in [(signal.SIGINT, 20), (signal.SIGTERM, 10), (signal.SIGKILL, 2)]:
        try:
            os.killpg(process.pid, sig)
        except ProcessLookupError:
            break
        deadline = time.monotonic()+grace
        while time.monotonic() < deadline:
            process.poll()  # Reap the leader so it does not keep a zombie group alive.
            if not group_exists(process.pid):
                break
            time.sleep(.1)
        if not group_exists(process.pid):
            break
    if group_exists(process.pid):
        raise RuntimeError(f'Could not confirm process group {process.pid} stopped.')
    try:
        process.wait(timeout=2)
    except subprocess.TimeoutExpired:
        raise RuntimeError('Could not stop the demo process group.')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--api-port', type=int, default=18080)
    parser.add_argument('--ui-port', type=int, default=5173)
    args = parser.parse_args()
    if os.name != 'posix':
        parser.error('Use the two-terminal instructions in frontend/README.md on Windows.')
    if not all(1 <= p <= 65535 for p in [args.api_port, args.ui_port]) or args.api_port == args.ui_port:
        parser.error('Use distinct ports from 1 to 65535.')
    env = os.environ.copy()
    cache = Path.home()/'.cache/customer-payment-tools'
    jdk = cache/'amazon-corretto-17.jdk/Contents/Home'
    maven = cache/'apache-maven-3.9.11/bin/mvn'
    node = cache/'node-runtime/node_modules/node/bin'
    if not env.get('JAVA_HOME') and jdk.is_dir():
        env['JAVA_HOME'] = str(jdk)
    if not env.get('MAVEN_BIN') and not shutil.which('mvn') and maven.is_file():
        env['MAVEN_BIN'] = str(maven)
    if (node/'node').is_file():
        env['PATH'] = str(node)+os.pathsep+env.get('PATH', '')
    npm = shutil.which('npm', path=env.get('PATH'))
    if not npm or not (ROOT/'frontend/node_modules/vite').is_dir():
        parser.error('Install Node.js 22.12+ or 24 LTS, then run: cd frontend && npm ci')
    # Terminal close and ordinary service termination follow the same cleanup path.
    def interrupt(_signum, _frame):
        raise KeyboardInterrupt
    signal.signal(signal.SIGTERM, interrupt)
    signal.signal(signal.SIGHUP, interrupt)
    processes = []
    exit_code = 0
    cleanup_failed = False
    try:
        available(args.api_port)
        available(args.ui_port)
        backend = subprocess.Popen([sys.executable, str(ROOT/'backend/scripts/test_mysql.py'), '--demo', '--port', str(args.api_port)], cwd=ROOT, env=env, start_new_session=True)
        processes.append(backend)
        deadline = time.monotonic()+120
        while time.monotonic() < deadline:
            if backend.poll() is not None:
                raise RuntimeError('Disposable backend exited. Check the toolchain and preceding log.')
            try:
                with urllib.request.urlopen(f'http://127.0.0.1:{args.api_port}/api/reports/summary', timeout=1) as response:
                    if response.status == 200:
                        break
            except OSError:
                time.sleep(.3)
        else:
            raise RuntimeError('Backend did not become ready within 120 seconds.')
        env['API_TARGET'] = f'http://127.0.0.1:{args.api_port}'
        frontend = subprocess.Popen([npm, 'run', 'dev', '--', '--port', str(args.ui_port)], cwd=ROOT/'frontend', env=env, start_new_session=True)
        processes.append(frontend)
        print(f'\nUI: http://127.0.0.1:{args.ui_port}\nDisposable data only. Ctrl+C stops the servers and deletes the demo database.\n', flush=True)
        while all(p.poll() is None for p in processes):
            time.sleep(.5)
        raise RuntimeError('A server exited; shutting down the remaining demo processes.')
    except KeyboardInterrupt:
        print('\nStopping frontend and disposable backend…', flush=True)
    except (OSError, RuntimeError) as error:
        print(str(error), file=sys.stderr)
        exit_code = 1
    finally:
        for sig in [signal.SIGINT, signal.SIGTERM, signal.SIGHUP]:
            signal.signal(sig, signal.SIG_IGN)
        for process in reversed(processes):
            try:
                stop(process)
            except (OSError, RuntimeError, subprocess.CalledProcessError) as error:
                cleanup_failed = True
                print(f'Demo cleanup failed: {error}', file=sys.stderr)
    return 1 if cleanup_failed else exit_code


if __name__ == '__main__':
    raise SystemExit(main())
