[CmdletBinding()]
param([switch]$Configure)

$ErrorActionPreference = 'Stop'
$folder = Join-Path $env:LOCALAPPDATA 'PoetCompanion'
$file = Join-Path $folder 'client-check.credential.xml'
if ($Configure) {
    # Only the user invokes this mode. Windows encrypts the secure string
    # for this account and machine when exporting the credential.
    $username = Read-Host 'IdleTK website HTTP username'
    $password = Read-Host 'IdleTK website HTTP password' -AsSecureString
    if (!$username -or !$password.Length) { throw 'Both fields are required.' }
    $credential = [System.Management.Automation.PSCredential]::new($username,$password)
    $null = New-Item -ItemType Directory -Path $folder -Force
    $credential | Export-Clixml -LiteralPath $file
}

$priorUser = $env:IDLETK_USER
$priorPassword = $env:IDLETK_PASSWORD
try {
    if (Test-Path -LiteralPath $file) {
        $credential = Import-Clixml -LiteralPath $file
        $env:IDLETK_USER = $credential.UserName
        $env:IDLETK_PASSWORD = $credential.GetNetworkCredential().Password
    }
    & node.exe (Join-Path $PSScriptRoot 'check-idletk-client.cjs')
    $result = $LASTEXITCODE
} finally {
    $env:IDLETK_USER = $priorUser
    $env:IDLETK_PASSWORD = $priorPassword
}
exit $result
