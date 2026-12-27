<#
.SYNOPSIS
    Wakes the remote Shadow PC via the local Shadow PC desktop client and waits
    until the remote VoiceStudio backend is reachable over Tailscale.

.EXAMPLE
    # Set once in your User environment (or pass via flags):
    [Environment]::SetEnvironmentVariable('VOICESTUDIO_URL', 'https://shadow-pc.your-tailnet.ts.net', 'User')
    [Environment]::SetEnvironmentVariable('OMNIVOICE_API_KEY', 'your-secret-key', 'User')

    # Wake Shadow PC and wait for VoiceStudio:
    .\scripts\wake-shadow-voicestudio.ps1

.EXAMPLE
    # Explicit parameters, health-check only (do not launch Shadow):
    .\scripts\wake-shadow-voicestudio.ps1 -VoiceStudioUrl "https://shadow-pc.your-tailnet.ts.net" -ApiKey "your-key" -CheckOnly
#>

[CmdletBinding()]
param(
    [string]$VoiceStudioUrl = $env:VOICESTUDIO_URL,
    [string]$ApiKey = $env:OMNIVOICE_API_KEY,
    [string]$ShadowExe = "C:\Users\Benjamin Hinnum\AppData\Local\Programs\shadow\Shadow PC.exe",
    [int]$TimeoutSeconds = 180,
    [int]$PollIntervalSeconds = 5,
    [switch]$CheckOnly
)

$ErrorActionPreference = "Stop"
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

if ([string]::IsNullOrWhiteSpace($VoiceStudioUrl)) {
    Write-Error "VoiceStudioUrl is required. Pass -VoiceStudioUrl 'https://<shadow>.<tailnet>.ts.net' or set the VOICESTUDIO_URL environment variable."
    exit 2
}

$baseUrl = $VoiceStudioUrl.TrimEnd('/')

function Test-VoiceStudioReady {
    param([string]$Base, [string]$Key)

    $headers = @{}
    if (-not [string]::IsNullOrWhiteSpace($Key)) {
        $headers["Authorization"] = "Bearer $Key"
    }

    foreach ($path in @("/health", "/api/health", "/")) {
        $uri = "$Base$path"
        try {
            $resp = Invoke-WebRequest -Uri $uri -Headers $headers -Method Get -TimeoutSec 5 -UseBasicParsing
            if ($resp.StatusCode -ge 200 -and $resp.StatusCode -lt 400) {
                return $true
            }
        }
        catch {
            # Continue trying fallback paths / wait for boot
        }
    }
    return $false
}

Write-Host "[VoiceStudio] Checking $baseUrl ..." -ForegroundColor Cyan
if (Test-VoiceStudioReady -Base $baseUrl -Key $ApiKey) {
    Write-Host "[VoiceStudio] READY (already online)." -ForegroundColor Green
    exit 0
}

if ($CheckOnly) {
    Write-Host "[VoiceStudio] OFFLINE (-CheckOnly specified; not launching Shadow PC)." -ForegroundColor Yellow
    exit 1
}

if (-not (Test-Path $ShadowExe)) {
    Write-Error "Shadow PC client not found at '$ShadowExe'. Pass -ShadowExe with the correct path."
    exit 2
}

$existing = Get-Process -Name "Shadow*" -ErrorAction SilentlyContinue
if ($existing) {
    Write-Host "[Shadow] Client already running; waiting for Shadow PC + VoiceStudio to come online..." -ForegroundColor Yellow
} else {
    Write-Host "[Shadow] Launching Shadow PC client to wake VM..." -ForegroundColor Cyan
    Start-Process -FilePath $ShadowExe
}

$deadline = (Get-Date).AddSeconds($TimeoutSeconds)
$attempt = 0

while ((Get-Date) -lt $deadline) {
    $attempt++
    Start-Sleep -Seconds $PollIntervalSeconds
    $remaining = [math]::Max(0, [int]($deadline - (Get-Date)).TotalSeconds)
    Write-Host "[VoiceStudio] Waiting for backend... (check #$attempt, ${remaining}s left)" -ForegroundColor DarkGray

    if (Test-VoiceStudioReady -Base $baseUrl -Key $ApiKey) {
        Write-Host "[VoiceStudio] READY at $baseUrl" -ForegroundColor Green
        exit 0
    }
}

Write-Error "[VoiceStudio] Timed out after ${TimeoutSeconds}s waiting for $baseUrl. Check that Shadow PC started streaming, Tailscale is in unattended mode, and VoiceStudio auto-started."
exit 1
