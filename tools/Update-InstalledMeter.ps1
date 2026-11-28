[CmdletBinding()]
param(
    [string]$SourceRepository,
    [string]$InstalledRepository = (Join-Path $env:USERPROFILE 'Documents\FL\idletk'),
    [string]$GitExe,
    [switch]$UpdateOnly,
    [switch]$Offline
)

$ErrorActionPreference = 'Stop'
$env:GIT_TERMINAL_PROMPT = '0'
$env:GCM_INTERACTIVE = 'Never'
if (!$SourceRepository) { $SourceRepository = Split-Path $PSScriptRoot -Parent }
$source = (Get-Item -LiteralPath $SourceRepository).FullName
$installed = (Get-Item -LiteralPath $InstalledRepository).FullName
if ($source -eq $installed) { throw 'The development and installed checkouts must be separate.' }

if (!$GitExe -or !(Test-Path -LiteralPath $GitExe -PathType Leaf)) {
    $command = Get-Command git.exe -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1
    if ($command) { $GitExe = $command.Source }
    else {
        $runtime = Get-AppxPackage '*CodexPrimaryRuntime*' | Sort-Object Version -Descending | Select-Object -First 1
        if ($runtime) { $GitExe = Join-Path $runtime.InstallLocation 'dependencies\native\git\cmd\git.exe' }
    }
}
if (!$GitExe -or !(Test-Path -LiteralPath $GitExe -PathType Leaf)) { throw 'Git for Windows could not be found.' }

function Invoke-MeterGit($repo, [string[]]$arguments) {
    $lines = & $GitExe -c ('safe.directory=' + $repo.Replace('\','/')) -C $repo @arguments
    if ($LASTEXITCODE -ne 0) { throw "Git $($arguments[0]) failed in $repo." }
    $lines
}
function Has-Commit($repo, $commit) {
    $null = & $GitExe -c ('safe.directory=' + $repo.Replace('\','/')) -C $repo rev-parse --verify --quiet "$commit^{commit}"
    return ($LASTEXITCODE -eq 0)
}
function Is-Ancestor($repo, $older, $newer) {
    & $GitExe -c ('safe.directory=' + $repo.Replace('\','/')) -C $repo merge-base --is-ancestor $older $newer
    if ($LASTEXITCODE -gt 1) { throw 'Unable to verify release history.' }
    return ($LASTEXITCODE -eq 0)
}
function Get-Release($repo, $branch) {
    $commit = Invoke-MeterGit $repo @('log','-1','--format=%H',$branch,'--','IdleTK-Browser-Meter.zip')
    if (!$commit) { throw "No packaged release on $branch." }
    $manifest = (Invoke-MeterGit $repo @('show',"${commit}:IdleTK-Browser-Meter/manifest.json")) -join "`n" | ConvertFrom-Json
    [pscustomobject]@{
        Commit=$commit
        Version=[version]$manifest.version
        HasIcons=[bool]($manifest.icons -and $manifest.action.default_icon)
    }
}
foreach ($repo in $source,$installed) {
    if (!(Test-Path -LiteralPath (Join-Path $repo 'IdleTK-Browser-Meter\manifest.json'))) { throw "Missing extension in $repo." }
    $origin = Invoke-MeterGit $repo @('remote','get-url','origin')
    if ($origin -notmatch '^(https://github\.com/|git@github\.com:|ssh://git@github\.com/)rdchris/idletk(\.git)?/?$') { throw "Unexpected origin in $repo." }
}

# An installation and a scheduled check may start together. The lock releases on process exit.
$gitDir = Invoke-MeterGit $installed @('rev-parse','--absolute-git-dir')
$lockFile = Join-Path $gitDir 'idletk-release.lock'
$lock = [IO.File]::Open($lockFile, 'OpenOrCreate', 'ReadWrite', 'None')
try {
    $branch = Invoke-MeterGit $installed @('branch','--show-current')
    $current = Invoke-MeterGit $installed @('rev-parse','HEAD')
    if ($branch -eq 'main') {
        if (!(Is-Ancestor $installed $current 'refs/remotes/origin/main')) { throw 'Installed main has local commits. Preserving this checkout.' }
    } elseif ($branch -or !(Has-Commit $installed "refs/idletk/installed/$current")) {
        throw 'The installed checkout is on a user-selected revision. Preserving this checkout.'
    }
    if (Invoke-MeterGit $installed @('status','--porcelain','--untracked-files=no')) { throw 'The installed checkout has local edits. Preserving those files.' }

    if (!$Offline) {
        # A failed network check still permits installation of a committed local build.
        & $GitExe -c ('safe.directory=' + $installed.Replace('\','/')) -C $installed fetch --quiet --no-tags origin refs/heads/main:refs/remotes/origin/main
        if ($LASTEXITCODE -ne 0) { Write-Warning 'GitHub could not be reached. Using the releases already on this PC.' }
    }
    $local = Get-Release $source 'refs/heads/main'
    $remote = Get-Release $installed 'refs/remotes/origin/main'
    $release = $local
    # Concurrent publishing can put a newer version number on a branch still missing the icon fix.
    if (($remote.HasIcons -or !$local.HasIcons) -and ($remote.Version -gt $local.Version -or
        ($remote.Version -eq $local.Version -and (Has-Commit $installed $local.Commit) -and
        (Is-Ancestor $installed $local.Commit $remote.Commit)))) { $release = $remote }
    $currentManifest = (Invoke-MeterGit $installed @('show','HEAD:IdleTK-Browser-Meter/manifest.json')) -join "`n" | ConvertFrom-Json
    if ($release.Version -lt [version]$currentManifest.version) { throw 'The installed version is newer. Keeping it.' }
    if ($release.Commit -ne $current) {
        if (!(Has-Commit $installed $release.Commit)) {
            $bundle = Join-Path ([IO.Path]::GetTempPath()) ('idletk-' + [guid]::NewGuid() + '.bundle')
            try {
                Invoke-MeterGit $source @('bundle','create',$bundle,'refs/heads/main')
                $null = Invoke-MeterGit $installed @('bundle','unbundle',$bundle)
            } finally { if (Test-Path -LiteralPath $bundle) { Remove-Item -LiteralPath $bundle } }
        }
        if ($branch -eq 'main' -and $release.Commit -eq $remote.Commit) {
            Invoke-MeterGit $installed @('merge','--ff-only','--no-overwrite-ignore',$release.Commit)
        } else {
            # Keep main intact when a local packaged build is ahead of GitHub.
            Invoke-MeterGit $installed @('update-ref',"refs/idletk/installed/$($release.Commit)",$release.Commit)
            Invoke-MeterGit $installed @('switch','--no-overwrite-ignore','--detach',$release.Commit)
        }
    }
    if ((Invoke-MeterGit $installed @('rev-parse','HEAD')) -ne $release.Commit) { throw 'The installed revision could not be verified.' }
    Write-Output "Chrome's existing extension folder is on version $($release.Version)."
} finally { $lock.Dispose() }

if ($UpdateOnly) { return }
$sid = [Security.Principal.WindowsIdentity]::GetCurrent().User.Value
$name = "IdleTK extension updates ($sid)"
$ps = Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe'
$parameters = '-NoProfile -NonInteractive -WindowStyle Hidden -ExecutionPolicy RemoteSigned -File "{0}" -SourceRepository "{1}" -InstalledRepository "{2}" -GitExe "{3}" -UpdateOnly' -f $PSCommandPath,$source,$installed,$GitExe
$action = New-ScheduledTaskAction -Execute $ps -Argument $parameters
$trigger = New-ScheduledTaskTrigger -Once -At (Get-Date).AddMinutes(5) -RepetitionInterval (New-TimeSpan -Minutes 5)
$principal = New-ScheduledTaskPrincipal -UserId $sid -LogonType Interactive -RunLevel Limited
$settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -MultipleInstances IgnoreNew -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit (New-TimeSpan -Minutes 4)
$null = Register-ScheduledTask -TaskName $name -Action $action -Trigger $trigger -Principal $principal -Settings $settings -Force
Write-Output 'Automatic updates are enabled. After a hunt, click Reload in chrome://extensions. Close and reopen the meter once to refresh its Windows icon.'
