---
name: uos-scaffold-workspace
description: Make, refresh and test a µOS++ IIIe SMP test workspace with micro-os-scaffold, from the clones to the CTest results. Clone the scaffolder and the SMP suite (branch smp-development-8.1, all submodules), discover the platforms and tests, scaffold a workspace for the platforms or tests chosen (optionally with µTest++ and the StateOS stdc++ package), keep the hand-made tests across re-scaffolds, build it, and run its tests: native and QEMU at once, hardware (hwd) only when the user asks and the board is connected. Use for "scaffold a workspace for <board>", "re-scaffold the examples from the suite", "run the workspace tests", "add a local test".
---

# Scaffold and test a µOS++ IIIe SMP workspace

The scaffolder (`dan-maio/micro-os-scaffold`, branch `main`) reads a µOS++
source, the SMP suite, and writes a self-contained workspace: the kernel, the
port and device packages the platform needs, the test harness with only the
selected tests, a `scaffold.json` that records everything, and one entry
point, `run.sh`. The reference workspaces are in
`dan-maio/micro-os-scaffold-ctest-examples` (ten of them, one per folder).

Every git command runs with the git 2.56.1 workaround:

```sh
export GIT_CONFIG_COUNT=1 GIT_CONFIG_KEY_0=core.commitGraph GIT_CONFIG_VALUE_0=false
```

## The repositories

| What | Repository, branch | Local checkout |
| --- | --- | --- |
| scaffolder | `dan-maio/micro-os-scaffold`, `main` | `~/Work/micro-os-scaffold` |
| example workspaces | `dan-maio/micro-os-scaffold-ctest-examples`, `main` | `~/Work/micro-os-scaffold-ctest-examples` |
| source: the SMP suite | `dan-maio/micro-os-plus-iii-suite`, `smp-development-8.1` | `~/Work_SMP/micro-os-plus-iii-suite` |

In the suite, the kernel (`rtos`) and the five ports
(`targets/architectures/*`) are on `smp-development-8.1`; the device packages
(`targets/devices/*`) stay on `smp` or `xpack-development`; the third-party
xPacks are in `external/` (lwIP in `3rd-party/`). The suite records each
submodule's commit; never move a submodule off the commit the suite records.

The scaffolder and the examples have two remotes: `origin` (GitHub) and
`local` (a bare backup). Push GitHub first, the backup last, and only when
the user asks.

## Step 1: the clones

The scaffolder needs only Node.js 18 or newer:

```sh
git clone https://github.com/dan-maio/micro-os-scaffold.git ~/Work/micro-os-scaffold
```

The suite with all its submodules (about 30). In an existing clone, refresh
it instead; never delete a non-empty folder:

```sh
git clone -b smp-development-8.1 --recurse-submodules \
  https://github.com/dan-maio/micro-os-plus-iii-suite.git ~/Work_SMP/micro-os-plus-iii-suite
# or, in an existing clone:
cd ~/Work_SMP/micro-os-plus-iii-suite
git fetch origin && git switch smp-development-8.1 && git pull --ff-only
git submodule sync --recursive && git submodule update --init --recursive
```

Check: `git submodule status` shows no `-`, `+` or `U` in front of any line,
and `git status --short` is empty. The scaffolder refuses a source with an
empty submodule folder.

The toolchains, CMake, Ninja, QEMU and OpenOCD come from the xPack store
(`~/.local/xPacks`). On a new machine run, once, in the suite's
`rtos/tests`: `npm install`, then `xpm install --config <configuration>` for
each configuration needed. The scaffolder prints a warning for anything it
cannot find; it never invents a path.

## Step 2: discover

```sh
cd ~/Work/micro-os-scaffold
node bin/scaffold.js discover --source ~/Work_SMP/micro-os-plus-iii-suite
```

It lists the kernel and package commits, then every platform with its kind
(`hwd`, `qemu`, `qemu+hwd`, `host/upstream`), its tests with ids
(`<n>.<m>`), and its configurations. Pick by name, not by id: ids move when
platforms are added.

## Step 3: scaffold

A new workspace (the destination is created; an existing one is refreshed):

```sh
node bin/scaffold.js scaffold /path/to/workspace \
  --source ~/Work_SMP/micro-os-plus-iii-suite \
  --select aarch64-rpi4b.smp_test0 --yes
```

| Option | Effect |
| --- | --- |
| `--select <platform>` | the whole platform, every test |
| `--select <platform>.<test>,...` | only these tests (the harness tests come with them) |
| `--micro-test-plus https://github.com/micro-os-plus/micro-test-plus-xpack.git --micro-test-plus-ref v6.0.0` | µTest++ and its `mtp-example`, `mtp-args` (`mtp-smp` on SMP boards) |
| `--stdcpp` | the StateOS stdc++ package; with µTest++ also `mtp-stdcpp` |
| `--config <name>` | only this configuration (repeatable) |
| `--no-build` | do not run the verification build |
| `--lean` (default), `--minimal`, `--full` | how much of the harness to copy |

The scaffold ends with a verification build of each configuration
(`run.sh build`); its log is `build-logs/<configuration>.build.log` and the
result is in `scaffold.json` (`build.results`). The summary line
`build: PASS` is the check.

## Step 4: re-scaffold (refresh from a newer source)

Give only the source: the selection, the configurations and the options
(µTest++, stdc++) come from the workspace's `scaffold.json`:

```sh
node bin/scaffold.js scaffold /path/to/workspace \
  --source ~/Work_SMP/micro-os-plus-iii-suite --yes
```

The build folder (`micro-os-plus-iii/tests/build/`) is kept, so CMake cache
settings (`-D` values such as Wi-Fi credentials or `UOS_MQPRO_LOADER`)
survive. For all ten examples, run it once per workspace folder (the root
folder is the WeAct F411 workspace), one after the other, never two at once.
Afterwards check `scaffold.json`: `sourceCommit` is the suite's commit and
`kernel.commit` the `rtos` commit.

### When the suite or its kernel moves

The `smp-development-8.1` branches move (the kernel went from `1f9ef2d7` to
`e215ef4c` between 2026-12-30 and 2027-01-01, with upstream's
`xpack-development-8.1-posix` merged in). Before re-scaffolding:

1. Refresh the suite (step 1) and read what changed since the commits the
   workspaces record (`sourceCommit`, `kernel.commit`):
   `git log --oneline <sourceCommit>..HEAD` in the suite and
   `git log --oneline <kernel.commit>..HEAD` in `rtos`; for the tests,
   `git diff --name-status <kernel.commit>..HEAD -- tests` in `rtos`. The
   scaffolder reads only the kernel's `tests/`, not the suite's own
   `tests/` folder.
2. Run `discover` and note the new tests of each platform the workspaces
   use.
3. **New tests reach a workspace only if its selection allows it.** A
   workspace that selects a whole platform (`"all": true` in
   `scaffold.json`, such as `luckfox-lyra`) gets them with `--source` alone.
   A workspace with a list of tests does not: re-scaffold it with
   `--select`, naming the tests it already has **and** the new ones
   (`--select` replaces the recorded list). On 2027-01-02:
   `--select aarch64-rpi4b.clock-test,aarch64-rpi4b.smp-wake-test,aarch64-rpi4b.smp-cpu-online-test`
   and
   `--select cortexm-pico2.smp-test4,cortexm-pico2.smp-wake-test,cortexm-pico2.smp-cpu-online-test`.
   The µTest++ and stdc++ options still come from `scaffold.json`.
4. Check the kept files (step 5), then build and run (step 6).

A board test may be a thin wrapper that `#include`s a portable source
(`#include "../../../../sources/smp-wake-test/main.cpp"` in the Pico 2's
`smp-wake-test`). The scaffolder keeps such a `tests/sources/<name>/` since
2027-01-02; an older one pruned it and the build stopped with
`fatal error: ../../../../sources/<name>/main.cpp: No such file or
directory`.

A board test may also be a group of tests two levels down, each folder
with its own `main.cpp` (the Pi 4 B's `tutor`: 21 lessons, `1cpu` and
`4cpu` each, 42 CTest cases and about 5000 build steps). `discover` lists
the group as one test (`aarch64-rpi4b.tutor`), so a workspace gets it only
when it selects the whole platform or names it; before 2027-01-02 the
scaffolder copied it into every Pi 4 B workspace and it was built there.

## Step 5: local tests and local files

A test or file made by hand survives a re-scaffold only when
`scripts/local-tests.txt` names it (the scaffolder never writes that file):

```text
# a test folder of the platform, by name
smp-stdcpp-test
# any file or folder of the workspace, kept as it is
keep micro-os-plus-iii/tests/platforms/riscv-mangopi-mq-pro/cmake/jtag-run.cmake
```

A `keep` entry also hides the suite's newer version of that file. After a
suite update, compare each kept file with the suite's copy
(`git -C ~/Work_SMP/micro-os-plus-iii-suite/rtos log <old>..HEAD -- <path>`);
merge the suite's change into the kept copy by hand when there is one.

## Step 6: build and run

In the workspace:

```sh
./run.sh list              # build, list the CTest cases (* selected, L local)
./run.sh                   # build, run the selected tests, no hardware
./run.sh test <name> ...   # some tests (folder name, CTest name or id)
./run.sh --hwd-only        # only the hardware cases (board connected)
./run.sh all               # everything, hardware included
./run.sh -c <configuration> ...
```

`run.sh` never runs `xpm link`: it links the workspace's own copies of the
packages into `build/<configuration>/xpacks/`. Never run `xpm link` in a
scaffolded workspace. Results: `<build>/ctest.log`, `<build>/ctest.xml`,
and a `.tap` file per µTest++ test.

**Hardware cases run only when asked for.** A bare `./run.sh` leaves the
`-hwd` cases out; on a hardware-only platform (the root and
`weactf411-spi-stdcpp` WeAct F411, `luckfox-lyra`, `riscv-mangopi-mq-pro`)
it prints "Only hardware (-hwd) cases are selected ...: nothing run" and
exits 0. They run with `--hwd`, `--hwd-only`, `all`, or a test named on the
command line or with `-R`, so never name a hardware test, nor use those
options, unless that board's run was asked for. (Before 2026-12-30 a bare
`./run.sh` ran them when nothing else matched; a re-scaffold brings the new
`run.sh`. Such a run once took the Lyra's WCH-Link in the middle of a Lyra
load: a WeAct OpenOCD with no `UOS_HW_ADAPTER_SERIAL` takes the first
CMSIS-DAP probe it finds.)

**One hardware run at a time**, on the whole machine, unless each OpenOCD
is pinned to its own probe by serial. **Never run another board beside the
Lyra**, even with each probe pinned: on 2027-01-02 every Lyra image load
that overlapped a Pi 4 B run failed ("Failed to write memory at
0x80110080", 5 tests), and the same tests passed alone. Ask the user to
plug cables in before a run, not during it: the same day the Lyra lost its
cores ("Could not initialize the APB-AP") in the test that was running
when its USB cable went in.

**Tests that wait for the PC** (a USB host tool, a TCP client): start the
test, find the device the way the suite's `HOWTO.md` says (`lsusb -d
<vid:pid>` for USB; ping and `ip neigh` with the board's MAC prefix for the
LAN), then run the test folder's host script. Never open a connection to
the device's service to check that it is up (for example a `/dev/tcp` probe
of `wifi-tcp-server`'s port 7): the test serves one client, takes that
one, and passes on it, so the PASS is worthless and the real transfer gets
no echo. Check the board's own report (in CTest's `LastTest.log`) for the
byte count and CRC before trusting the verdict.

**Wi-Fi settings** go only into a build folder's CMake cache
(`UOS_CMAKE_ARGS="-D WIFI_TEST_SSID=... -D WIFI_TEST_PASS=..." ./run.sh
build`, the values read inside the same command from a git-ignored file or
another build cache). Keep that command's output in a scratch file, print
only redacted lines, then delete it; check the cache entries by their length
only.

A case passed only when CTest says so (`Passed`, and the summary
`100% tests passed`). A hardware case reports `RESULT: PASS`, `RESULT: FAIL`
or `RESULT: SKIP`.

### Hardware (hwd) runs

Only when the user asks, for the board the user names, after the user has
connected it. Before each run check that the probe and the board are there
(`lsusb`, and for the MangoPi `xfel version`); if one is missing, say which
and stop. The board-by-board procedure is in the suite's `HOWTO.md`
(sections 7 and 8) and in the examples' `HOW-TO-RUN.md`.

| Workspace | Board | Probe and notes |
| --- | --- | --- |
| `.` (root), `weactf411-spi-stdcpp` | WeAct STM32F411 | CMSIS-DAP; select with `UOS_HW_ADAPTER_SERIAL` when several probes are plugged in |
| `pico2-smp-stdcpp` | Pico 2 (RP2350, 2x M33) | Raspberry Pi Debug Probe (`UOS_HW_ADAPTER_SERIAL=E6633861A34C2E38` here), `./run.sh --hwd`. If every case fails at once with `Failed to read memory at 0xe000ed00` / `Examination failed`, the RP2350 last booted a RISC-V image: ask the user to boot it once in Arm mode (BOOTSEL and an Arm `.uf2`) |
| `rpi4b-smp` | Raspberry Pi 4 B, AArch64 | CMSIS-DAP JTAG probe on a Pico (`UOS_HW_ADAPTER_SERIAL=E661410403809139` here), `./run.sh --hwd`: the board and QEMU cases in one run. `mtp-eth-net` needs the Ethernet cable. `Invalid ACK` while loading an image is the debug link, not the test: ask the user to reset the board, then repeat that test |
| `rpi-zero-2w-aarch32*`, `rpi-zero-2w-aarch64*` | Pi Zero 2 W | `PROBE=jlink` (default), `olimex`, `cmsis-dap` (with the JTAG probe on Pico, plus `UOS_HW_ADAPTER_SERIAL`); AArch32 needs the 32-bit boot. In the `*-usb-stdcpp` workspaces run the non-USB cases with `-R`, then each USB test alone: start it, wait for the gadget (`lsusb -d 1d6b:0104`), then run the test folder's `host_xfer.py` (pyusb, no serial port) |
| `luckfox-lyra` | Luckfox Lyra (RK3506) | WCH-Link (`UOS_HW_ADAPTER_SERIAL=0001A0000001` here), `./run.sh --hwd-only`, about 30 minutes. The USB tests `smp_test6` and `smp_test7` need the host tool: `make` in `.../tests/smp_test6/host/` once, then, whenever the gadget `2207:0019` appears during the run, `output/usb_test_host --big <64 KiB file>`; the echo is `<file>.bak`, compare it. A watcher loop that polls `lsusb -d 2207:0019` does it unattended |
| `riscv-mangopi-mq-pro` | MangoPi MQ-Pro (D1) | `UOS_MQPRO_LOADER=jtag` (the default here: openocd-d1 and the pico-d1-probe `1209:0001` on the microSD sniffer; no card, so the 4 SD card tests SKIP) or `UOS_MQPRO_LOADER=xfel` (no probe, the microSD card in; run the 4 SD card tests by name). Both need the board in FEL (`xfel version` answers) before the run. The runner (`cmake/jtag-run.cmake`) does `xfel ddr d1` and `xfel jtag` itself before each test: **never run them by hand first**; done twice, the FEL boot ROM stops answering ("usb bulk send error") until the user replugs the OTG cable |

## Rules that always apply

- Never open a serial port (`/dev/ttyACM*`, `/dev/ttyUSB*`): the user's
  console is on it. Ask the user to read it.
- Never kill a process you did not start; never kill the user's OpenOCD.
- Never print, log or commit a Wi-Fi SSID or password. They live only in a
  build folder's `CMakeCache.txt`. Before every commit, scan the files to be
  committed for the values from the CMake caches and report only the count of
  matches, which must be 0.
- Never format an SD card or write a board's flash outside the ranges the
  suite's HOWTO allows; ask the user to handle cards and cables.
- No commit and no push without the user's approval.
- Never delete a build folder or a non-empty folder without asking.
- Diagnose from evidence (logs, `lsusb`, the CTest output), never by guess.

## Report

Per workspace: the suite and kernel commits, `build: PASS` or the failed
configuration with the first error, then per test run: passed of total, the
failed cases with their `RESULT:` line, and whether a failure was the board
(probe, power, card) or the test. Results go into the examples'
`HOW-TO-RUN.md` only with the user's approval; regenerate its PDF with
`pandoc HOW-TO-RUN.md -o HOW-TO-RUN.pdf --pdf-engine=weasyprint --css ~/Work/micro-os-scaffold/scaffold.css --metadata pagetitle=HOW-TO-RUN`.
