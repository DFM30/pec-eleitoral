# PEC Eleitoral — Urna | 0.1.0 Pré-Alpha

APP 02, projeto-fonte Android/web, experimental. Não é APK/AAB, não homologado e não destinado a eleições reais ou vinculantes. Identificador provisório `br.com.peceleitoral.urna`, independente da Central.

## Executar / compilar
Node 22, JDK 21, Android SDK compatível com Capacitor 7 (API 35), internet na compilação. No PowerShell, use `npm.cmd` em vez de `npm` caso a política de execução bloqueie scripts. No Linux use `npm` e `./gradlew`.

```powershell
npm.cmd install
npm.cmd test
npm.cmd run build
npm.cmd run android:init
npm.cmd run android:sync
cd android
.\gradlew.bat assembleDebug
```

`android:init` somente na primeira vez. APK esperado em `android/app/build/outputs/apk/debug/app-debug.apk`. O script de inicialização/sincronização acrescenta CAMERA e câmera opcional ao manifesto. Permissões da WebView, funcionamento offline Android, exportação e build completo não foram validados em dispositivo. A versão web não tem service worker; é o pacote Android que contém recursos locais. Para teste web, `npm.cmd run dev` no computador.

## Uso integrado
1. Central 0.1: criar eleição e cargos, bloquear configuração, gerar uma urna exclusiva, mostrar QR privado.
2. Urna: importar QR (ou colar o JSON), revisar e abrir. Não há alteração de regras após abertura. Não reimporta um ID já registrado no mesmo banco.
3. Iniciar cédula, escolher opções ou branco para cada cargo na ordem recebida, revisar, confirmar. Cancelar antes da confirmação descarta as escolhas. Somente totais são persistidos; não há cadastro de eleitor ou histórico de cédulas individuais.
4. Encerrar definitivamente; consultar boletim fixo e gerar QR. Central: ler QR na eleição correspondente. Central rejeita repetição do mesmo ID.

## Uso autônomo
Crie eleição local, cargos, seções textuais, opções e regras de seleção; ordene os cargos e confirme. O boletim local exibe totais e brancos; não é autorizado para importação na Central. Não calcula classificação final, vencedores ou distribuição de cadeiras. Seções seguem a ordem da lista, sem hierarquia territorial.

## Compatibilidade de métodos
A01/A02/A03/A04/A08 e B01–B06: até uma opção por cargo. A06: até o número de vagas ou limite explícito válido, sem repetir opção. A07: exige `votesAllowed` explícito menor que o número de vagas; Central 0.1 não envia e a Urna rejeita em vez de inventar regra. Em todos os modos é possível selecionar branco. A03 representa uma única etapa; não há segundo turno automático. Os códigos B01–B06 são coletados como voto único; a Central é responsável pelo cálculo. Não há voto nominal+legenda separado, preferencial, aprovação, pontuação, cumulativo, distritos, eleições encadeadas, 46 modalidades completas ou renovação parcial automática. Não há voto nulo separado. A urna não aplica barreira: a apuração final compete à Central.

## Protocolo e segurança
PEC-CONFIG v1 e PEC-BU v1 compatíveis com a Central 0.1. O envelope tem `payload` (string JSON) e `mac` (HMAC-SHA256 hexadecimal). `results` contém `contestId` e `votes` (`id`, `votes`), com `blank` e `ballots` adicionais que a Central atual não totaliza. O teste de integração importa uma cópia do `engine.js` da Central fornecida no ZIP original (fixture apenas de teste), verifica o HMAC com Web Crypto e chama a função `accept` original. Não é um teste ponta a ponta via câmera.

Proteções implementadas: validação e limites de entrada, IDs exclusivos no banco local, confirmação explícita por cédula, contagem atômica em IndexedDB com revisão compare-and-set, bloqueio após encerramento, HMAC por urna, CSP, DOM via textContent, sem telemetria implementada. QR privado contém a chave simétrica: quem o copiar pode forjar boletim ou clonar uma urna em outro aparelho. HMAC não é assinatura digital assimétrica. IndexedDB não é cofre criptográfico, não impede adulteração por dispositivo comprometido nem rollback/limpeza de dados. Não há autenticação de operador; qualquer pessoa com acesso à interface pode encerrar a votação. A Central aceita somente o primeiro boletim válido por ID, mas não garante que veio do dispositivo correto. Não há trilha auditável independente ou backup/restauração seguro. Sem identificação do eleitor, a prevenção de votação repetida por pessoa compete ao organizador. Não há QR segmentado; cargas grandes podem não caber. É possível mostrar JSON ou tentar baixar no navegador, mas Central 0.1 não importa arquivos; download Android não validado. Não publicar QR de configuração. 

Antes de publicação: revisar arquitetura de assinatura/registro de dispositivos e armazenamento de chaves, proteção de operador e auditoria, recuperação segura e testes de falhas/concorrência, testes em Android reais e integração câmera a câmera, completar métodos, atualizar Central, revisar dependências/lockfile e licenças, políticas vigentes da Play Store, privacidade, acessibilidade e assinatura AAB. Não houve auditoria independente. 

## Verificação realizada
7 testes unitários/de contrato passaram no Node 22. Sintaxe JS verificada. Instalação npm falhou com EAI_AGAIN (DNS do registry indisponível neste ambiente), portanto não foi possível gerar lockfile, verificar bundle Vite, executar a interface, auditar dependências ou compilar APK. Nenhuma alegação de segurança absoluta ou publicação pronta.
