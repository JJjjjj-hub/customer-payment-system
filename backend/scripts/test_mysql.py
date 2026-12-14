#!/usr/bin/env python3
"""Run Maven with a disposable local MySQL instance, never the user's database."""
import argparse, os, pathlib, shutil, socket, subprocess, tempfile, time

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--demo', action='store_true', help='Serve the demo on loopback with disposable data until Ctrl+C')
    parser.add_argument('--port', type=int, default=8080, help='Demo HTTP port')
    parser.add_argument('maven_args', nargs='*', default=[])
    args = parser.parse_args()
    if not 1 <= args.port <= 65535: parser.error('port must be in 1..65535')
    if args.demo and args.maven_args: parser.error('--demo cannot be combined with Maven goals')
    backend = pathlib.Path(__file__).resolve().parents[1]
    mysql_home = pathlib.Path(os.environ.get('MYSQL_BIN', '/usr/local/mysql/bin'))
    suffix = '.exe' if os.name == 'nt' else ''
    mysqld = mysql_home / ('mysqld' + suffix)
    admin = mysql_home / ('mysqladmin' + suffix)
    client = mysql_home / ('mysql' + suffix)
    maven = os.environ.get('MAVEN_BIN') or shutil.which('mvn')
    if not mysqld.is_file() or not maven:
        parser.error('Set MYSQL_BIN (directory) and MAVEN_BIN (mvn executable), and JAVA_HOME to JDK 17')
    with tempfile.TemporaryDirectory(prefix='receipts-test-') as folder:
        root = pathlib.Path(folder)
        with socket.socket() as probe:
            probe.bind(('127.0.0.1', 0)); port = probe.getsockname()[1]
        data = root / 'data'
        init = subprocess.run(
            [str(mysqld), '--no-defaults', '--initialize-insecure', f'--datadir={data}'],
            capture_output=True, text=True, errors='replace')
        if init.returncode:
            raise RuntimeError(f'MySQL initialization failed:\n{init.stderr}\n{init.stdout}')
        local_connection = ['--no-defaults', '--protocol=TCP', '--host=127.0.0.1',
                            f'--port={port}', '-uroot']
        server_args = [str(mysqld), '--no-defaults', f'--datadir={data}', f'--port={port}',
                       '--bind-address=127.0.0.1', '--mysqlx=OFF',
                       f'--pid-file={root / "mysql.pid"}', '--default-time-zone=+08:00']
        if os.name == 'nt':
            server_args.append('--console')
        else:
            server_args.append(f'--socket={root / "mysql.sock"}')
        with (root/'mysql.log').open('w') as log:
            process = subprocess.Popen(server_args, stdout=log, stderr=log)
            try:
                for attempt in range(200):
                    if process.poll() is not None: raise RuntimeError((root/'mysql.log').read_text())
                    if subprocess.run([str(admin), *local_connection, 'ping'],
                                      stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL).returncode == 0:
                        break
                    time.sleep(.1)
                else: raise RuntimeError('MySQL startup timeout')
                subprocess.run([str(client), *local_connection, '-e',
                                'CREATE DATABASE receipts_test CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci'],
                               check=True)
                env=os.environ.copy()
                env['TEST_DB_DISPOSABLE']='true'
                env['TEST_DB_URL']=f'jdbc:mysql://127.0.0.1:{port}/receipts_test?connectionTimeZone=%2B08:00&forceConnectionTimeZoneToSession=true&allowPublicKeyRetrieval=true&useSSL=false'
                if args.demo:
                    env['DB_URL']=env['TEST_DB_URL']
                    env['DB_USERNAME']='root'
                    env['DB_PASSWORD']=''
                    demo = (backend / 'src/test/resources/demo').as_posix()
                    env['SPRING_FLYWAY_LOCATIONS'] = f'classpath:db/migration,filesystem:{demo}'
                    goals=['spring-boot:run',
                           f'-Dspring-boot.run.arguments=--server.address=127.0.0.1 --server.port={args.port}']
                    print(f'Demo http://127.0.0.1:{args.port}; Ctrl+C deletes all disposable data.',flush=True)
                else: goals=args.maven_args or ['verify']
                code=subprocess.run([maven,'-B','-ntp']+goals,cwd=backend,env=env).returncode
            except KeyboardInterrupt:
                code=130
            finally:
                subprocess.run([str(admin), *local_connection, 'shutdown'],
                               stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
                try: process.wait(timeout=10)
                except subprocess.TimeoutExpired: process.terminate();process.wait(timeout=10)
        raise SystemExit(code)
if __name__=='__main__': main()
