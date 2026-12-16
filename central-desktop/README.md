# PEC Eleitoral — Central Desktop 0.2.0 Pré-Alpha

Projeto-fonte comum para Windows 64 bits e Ubuntu 24.04 (Tauri 2 + Vite + JavaScript). Não contém executáveis compilados. Não substitui os APKs Android; a Urna 0.1.1 permanece com o protocolo v1.

## Ubuntu 24.04

Pré-requisitos: Node.js 22, npm, Rust estável e bibliotecas nativas. Instale as dependências conforme a documentação oficial do Tauri 2 (https://v2.tauri.app/start/prerequisites/):

```bash
sudo apt update
sudo apt install build-essential curl wget file pkg-config libwebkit2gtk-4.1-dev libxdo-dev libssl-dev libayatana-appindicator3-dev librsvg2-dev unzip
```

Se `cargo --version` não funcionar, instale Rust pelo procedimento oficial em https://rustup.rs/ e carregue `source "$HOME/.cargo/env"`. A instalação e primeira compilação exigem internet.

Na pasta extraída `pec-eleitoral-desktop`:

```bash
bash scripts/compilar-ubuntu.sh
```

O script executa testes, auditoria (não bloqueante) e build `.deb`, com dois jobs de Cargo por padrão, e copia o pacote para a pasta de downloads / PEC-Eleitoral-Desktop. Instale o arquivo gerado com `sudo apt install ./nome-do-pacote.deb` na respectiva pasta. O AppImage é opcional: `npm run linux:appimage` (pode exigir dependências adicionais, como FUSE e ferramentas de empacotamento). Para testar sem empacotar: `npm install && npm test && npm run linux:dev`.

## Windows 10/11 x64

Instale Node.js 22, Rust estável com toolchain MSVC (`rustup default stable-x86_64-pc-windows-msvc`), Microsoft C++ Build Tools (workload Desktop development with C++ e Windows SDK) e WebView2. Consulte https://v2.tauri.app/start/prerequisites/. Na pasta extraída, em PowerShell:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\compilar-windows.ps1
```

O script gera instalador NSIS `.exe`, com runtime WebView2 offline no instalador (requer download durante build). Não altera a política de execução permanentemente. O binário sem instalador, em `src-tauri/target/x86_64-pc-windows-msvc/release/`, ainda depende do WebView2 e não foi validado como versão portátil.

## Funcionalidades

Menu lateral; simulador com painel de resultados; sigla, cor e votos; importação CSV de opções (cabeçalho `nome;sigla;cor;votos`); seções e ordenação; QR por urna e texto equivalente; importação de boletim por texto, JSON, webcam ou QR em imagem; exportações PNG/PDF/CSV por cargo; projeção em tela cheia; tema escuro; backup AES-256-GCM com PBKDF2-SHA256 (600 mil iterações), senha de pelo menos 12 caracteres, restauração com validação do envelope dos boletins. A interface nativa e as permissões de câmera, clipboard e diálogos ainda necessitam testes em cada SO.

## Limitações de segurança e escopo

13 métodos/códigos experimentais de 46 planejados; turnos, empates formais, renovação parcial, distritos e outros ainda não completos. Não usar para eleição oficial ou vinculante. Os backups são criptografados, mas os dados ativos e as chaves de urnas continuam em localStorage; a proteção de instância única e a verificação de alterações não constituem armazenamento transacional. O QR/texto privado da configuração contém a chave HMAC: quem a copiar pode produzir boletins daquela urna; não há prevenção completa de clonagem. Um backup antigo pode restaurar estado anterior e perder boletins posteriores. Não opere duas centrais simultaneamente na mesma eleição. Não há identificação de eleitores. Não há sincronização pela internet ou telemetria implementada. O protocolo da Urna é compartilhado por cópia do motor de validação v1, não por dependência de rede.

Sem lockfiles, assinatura de instaladores, auditoria independente ou testes de dispositivos. Não foram instaladas as dependências npm/Rust nem compilados o frontend e os binários nativos neste ambiente. Os testes de lógica Node foram executados; não garantem o funcionamento completo da interface ou segurança de produção.
