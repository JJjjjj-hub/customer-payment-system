"""Regression for launcher-owned groups after the launcher itself exits."""
import importlib.util
import os
from pathlib import Path
import signal
import subprocess
import sys
import time
import unittest

spec = importlib.util.spec_from_file_location('dev_frontend', Path(__file__).with_name('dev_frontend.py'))
launcher = importlib.util.module_from_spec(spec)
spec.loader.exec_module(launcher)


class ProcessCleanupTest(unittest.TestCase):
    def test_stops_child_even_when_group_leader_already_exited(self):
        leader = subprocess.Popen([sys.executable, '-c',
            'import subprocess; p=subprocess.Popen(["sleep","30"], stdout=subprocess.DEVNULL); print(p.pid,flush=True)'],
            stdout=subprocess.PIPE, text=True, start_new_session=True)
        child_pid = int(leader.stdout.readline().strip())
        leader.wait(timeout=3)
        try:
            launcher.stop(leader)
            deadline = time.monotonic()+3
            while time.monotonic() < deadline:
                status = subprocess.run(['ps', '-o', 'stat=', '-p', str(child_pid)], capture_output=True, text=True).stdout.strip()
                if not status or status.startswith('Z'):
                    break
                time.sleep(.05)
            else:
                self.fail('launcher stop left its child process alive')
        finally:
            leader.stdout.close()
            try:
                os.killpg(leader.pid, signal.SIGKILL)
            except ProcessLookupError:
                pass


if __name__ == '__main__':
    unittest.main()
