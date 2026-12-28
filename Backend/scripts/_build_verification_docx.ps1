# Build a minimal Word .docx from VERIFICATION_LOG.md (no Word/pandoc needed).
$ErrorActionPreference = "Stop"
Add-Type -AssemblyName System.IO.Compression.FileSystem
Add-Type -AssemblyName System.IO.Compression

$mdPath = "D:\Eduaitor\VERIFICATION_LOG.md"
$outPath = "D:\Eduaitor\VERIFICATION_LOG.docx"
$lines = (Get-Content -Raw -Encoding UTF8 $mdPath) -split "`r?`n"

function Escape-Xml([string]$value) {
  return [System.Security.SecurityElement]::Escape($value)
}

# Keep the Word file font-proof: replace glyphs some viewers render as boxes.
function Convert-ToAsciiSafe([string]$value) {
  return $value.
    Replace([string][char]0x2192, '->').
    Replace([string][char]0x2014, '-').
    Replace([string][char]0x2013, '-').
    Replace([string][char]0x201C, '"').
    Replace([string][char]0x201D, '"').
    Replace([string][char]0x20B9, 'Rs.').
    Replace([string][char]0x00B7, '-')
}

$sb = New-Object System.Text.StringBuilder
[void]$sb.Append('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>')
[void]$sb.Append('<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>')

foreach ($line in $lines) {
  $text = Convert-ToAsciiSafe $line
  $bold = $false
  $size = 20
  $font = $null

  if ($text -match '^###\s+') {
    $text = $text -replace '^###\s+', ''
    $bold = $true; $size = 24
  } elseif ($text -match '^##\s+') {
    $text = $text -replace '^##\s+', ''
    $bold = $true; $size = 28
  } elseif ($text -match '^#\s+') {
    $text = $text -replace '^#\s+', ''
    $bold = $true; $size = 32
  } elseif ($text -match '^---\s*$') {
    $text = ''
  } elseif ($text -match '^\|') {
    $font = 'Consolas'; $size = 16
  } elseif ($text -match '^-\s+') {
    $text = '- ' + ($text -replace '^-\s+', '')
  }

  if ($text.Trim() -eq '') {
    [void]$sb.Append('<w:p/>')
    continue
  }

  $parts = $text -split '\*\*'
  [void]$sb.Append('<w:p><w:pPr><w:spacing w:after="60"/></w:pPr>')
  for ($i = 0; $i -lt $parts.Count; $i++) {
    $segment = $parts[$i]
    if ($segment -eq '') { continue }
    $isBold = $bold -or ($i % 2 -eq 1)
    [void]$sb.Append('<w:r><w:rPr>')
    if ($isBold) { [void]$sb.Append('<w:b/>') }
    $latinFont = if ($font) { $font } else { 'Calibri' }
    [void]$sb.Append("<w:rFonts w:ascii=`"$latinFont`" w:hAnsi=`"$latinFont`" w:cs=`"Nirmala UI`"/>")
    [void]$sb.Append("<w:sz w:val=`"$size`"/><w:szCs w:val=`"$size`"/></w:rPr><w:t xml:space=`"preserve`">$(Escape-Xml $segment)</w:t></w:r>")
  }
  [void]$sb.Append('</w:p>')
}

[void]$sb.Append('</w:body></w:document>')

$tmp = Join-Path $env:TEMP "eduaitor-verification-docx"
if (Test-Path $tmp) { Remove-Item $tmp -Recurse -Force }
New-Item -ItemType Directory -Path (Join-Path $tmp '_rels') -Force | Out-Null
New-Item -ItemType Directory -Path (Join-Path $tmp 'word') -Force | Out-Null

$utf8 = New-Object System.Text.UTF8Encoding($false)
$contentTypes = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>'
$rels = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>'

[System.IO.File]::WriteAllText((Join-Path $tmp '[Content_Types].xml'), $contentTypes, $utf8)
[System.IO.File]::WriteAllText((Join-Path $tmp '_rels\.rels'), $rels, $utf8)
[System.IO.File]::WriteAllText((Join-Path $tmp 'word\document.xml'), $sb.ToString(), $utf8)

if (Test-Path $outPath) { Remove-Item $outPath -Force }
# Build the zip manually so entry names use forward slashes (required by OOXML).
$zip = [System.IO.Compression.ZipFile]::Open(
  $outPath,
  [System.IO.Compression.ZipArchiveMode]::Create
)
try {
  foreach ($relative in @('[Content_Types].xml', '_rels/.rels', 'word/document.xml')) {
    $source = Join-Path $tmp ($relative -replace '/', '\')
    $entry = $zip.CreateEntry(
      $relative,
      [System.IO.Compression.CompressionLevel]::Optimal
    )
    $stream = $entry.Open()
    $bytes = [System.IO.File]::ReadAllBytes($source)
    $stream.Write($bytes, 0, $bytes.Length)
    $stream.Close()
  }
} finally {
  $zip.Dispose()
}
Remove-Item $tmp -Recurse -Force

$info = Get-Item $outPath
Write-Output "Created $($info.FullName) ($([math]::Round($info.Length / 1024, 1)) KB)"
