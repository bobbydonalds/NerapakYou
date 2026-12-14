#Requires -Version 7.2
param(
    [Parameter(Mandatory)][string]$IpAddress,
    [ValidateRange(1024, 65535)][int]$Port = 3443
)

$ErrorActionPreference = 'Stop'
$lanIp = $null
if ($IpAddress -notmatch '^(10\.|172\.(1[6-9]|2[0-9]|3[01])\.|192\.168\.)' -or
    -not [System.Net.IPAddress]::TryParse($IpAddress, [ref]$lanIp) -or $lanIp.ToString() -ne $IpAddress) {
    throw 'Gunakan alamat IPv4 privat komputer yang terhubung ke router.'
}

$project = [System.IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
$lanRoot = Join-Path $project 'data/lan-https'
$hostDir = Join-Path $lanRoot $IpAddress
New-Item -ItemType Directory -Path $hostDir -Force | Out-Null
$caDer = Join-Path $hostDir 'NerapakYou-LAN-CA.cer'
$caPem = Join-Path $hostDir 'ca.pem'
$leafPem = Join-Path $hostDir 'server.pem'
$leafKey = Join-Path $hostDir 'server-key.pem'

$reuse = $false
if ((Test-Path -LiteralPath $caDer) -and (Test-Path -LiteralPath $caPem) -and
    (Test-Path -LiteralPath $leafPem) -and (Test-Path -LiteralPath $leafKey)) {
    $existing = [System.Security.Cryptography.X509Certificates.X509Certificate2]::CreateFromPemFile($leafPem, $leafKey)
    try { $reuse = $existing.NotAfter -gt (Get-Date).AddHours(1) }
    finally { $existing.Dispose() }
}

if (-not $reuse) {
    $caKey = [System.Security.Cryptography.RSA]::Create(2048)
    $serverKey = [System.Security.Cryptography.RSA]::Create(2048)
    $root = $null
    $leaf = $null
    try {
        $hash = [System.Security.Cryptography.HashAlgorithmName]::SHA256
        $padding = [System.Security.Cryptography.RSASignaturePadding]::Pkcs1
        $rootRequest = [System.Security.Cryptography.X509Certificates.CertificateRequest]::new(
            "CN=NerapakYou LAN Test $IpAddress", $caKey, $hash, $padding
        )
        $rootRequest.CertificateExtensions.Add([System.Security.Cryptography.X509Certificates.X509BasicConstraintsExtension]::new($true, $true, 0, $true))
        $caUsage = [System.Security.Cryptography.X509Certificates.X509KeyUsageFlags]::KeyCertSign -bor
            [System.Security.Cryptography.X509Certificates.X509KeyUsageFlags]::CrlSign
        $rootRequest.CertificateExtensions.Add([System.Security.Cryptography.X509Certificates.X509KeyUsageExtension]::new($caUsage, $true))
        $rootRequest.CertificateExtensions.Add([System.Security.Cryptography.X509Certificates.X509SubjectKeyIdentifierExtension]::new($rootRequest.PublicKey, $false))
        $time = [DateTimeOffset]::UtcNow
        $root = $rootRequest.CreateSelfSigned($time.AddMinutes(-10), $time.AddDays(31))

        $serverRequest = [System.Security.Cryptography.X509Certificates.CertificateRequest]::new(
            "CN=$IpAddress", $serverKey, $hash, $padding
        )
        $san = [System.Security.Cryptography.X509Certificates.SubjectAlternativeNameBuilder]::new()
        $san.AddIpAddress($lanIp)
        $serverRequest.CertificateExtensions.Add($san.Build())
        $serverRequest.CertificateExtensions.Add([System.Security.Cryptography.X509Certificates.X509BasicConstraintsExtension]::new($false, $false, 0, $true))
        $serverUsage = [System.Security.Cryptography.X509Certificates.X509KeyUsageFlags]::DigitalSignature -bor
            [System.Security.Cryptography.X509Certificates.X509KeyUsageFlags]::KeyEncipherment
        $serverRequest.CertificateExtensions.Add([System.Security.Cryptography.X509Certificates.X509KeyUsageExtension]::new($serverUsage, $true))
        $purposes = [System.Security.Cryptography.OidCollection]::new()
        [void]$purposes.Add([System.Security.Cryptography.Oid]::new('1.3.6.1.5.5.7.3.1'))
        $serverRequest.CertificateExtensions.Add([System.Security.Cryptography.X509Certificates.X509EnhancedKeyUsageExtension]::new($purposes, $true))
        $serial = [System.Security.Cryptography.RandomNumberGenerator]::GetBytes(16)
        $leaf = $serverRequest.Create($root, $time.AddMinutes(-5), $time.AddDays(30), $serial)

        [System.IO.File]::WriteAllBytes($caDer, $root.Export([System.Security.Cryptography.X509Certificates.X509ContentType]::Cert))
        [System.IO.File]::WriteAllText($caPem, $root.ExportCertificatePem())
        [System.IO.File]::WriteAllText($leafPem, $leaf.ExportCertificatePem())
        [System.IO.File]::WriteAllText($leafKey, $serverKey.ExportPkcs8PrivateKeyPem())
    } finally {
        if ($leaf) { $leaf.Dispose() }
        if ($root) { $root.Dispose() }
        $serverKey.Dispose()
        $caKey.Dispose()
    }
}

@("NERAPAKYOU_LAN_HOST=$IpAddress", "NERAPAKYOU_LAN_PORT=$Port") |
    Set-Content -LiteralPath (Join-Path $lanRoot 'server.env') -Encoding ascii
Write-Output "Alamat HTTPS: https://${IpAddress}:${Port}/"
Write-Output "Sertifikat CA untuk HP: $caDer"
