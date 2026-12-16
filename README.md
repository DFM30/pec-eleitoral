# PEC Eleitoral

Conjunto experimental de aplicações para simular sistemas eleitorais, configurar eleições e visualizar a distribuição de cadeiras.

**Estado:** pré-alpha (0.1.x). Código-fonte da versão mais recente ainda pendente de importação neste repositório.

## Arquitetura
- **Central:** configuração de eleições, partidos, métodos de apuração e representação parlamentar em meia-lua ou disposição Westminster.
- **Urna:** configuração por QR ou texto, votação local, encerramento e emissão de boletim agregado.
- **Apuração:** módulo previsto para recepção e consolidação dos boletins.

## Tecnologias e conceitos
Aplicações web/Android, JavaScript, Capacitor, Node.js, JDK 21 e Android SDK 35; integração offline por QR e protocolo experimental de integridade.

## Desenvolvimento
O catálogo de métodos inclui sistemas majoritários, proporcionais, distritais e preferenciais. A cobertura integral do catálogo, os testes em dispositivos e a validação formal dos algoritmos permanecem pendentes.

Ambiente previsto: Node.js 22, npm, JDK 21 e Android SDK compatível com Capacitor. As instruções definitivas de build serão incluídas junto aos fontes.

## Limites
Projeto educacional, não homologado e inadequado para eleições oficiais ou vinculantes. Não possui garantias de segurança, auditoria ou integridade equivalentes a sistemas eleitorais oficiais.

Autor: Davi Freire Machado.
