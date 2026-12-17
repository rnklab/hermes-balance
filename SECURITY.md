# Privacidade, instalação e relatos de falhas

**Não compartilhe APK, ZAB, ZPK, QR de instalação ou arquivos gerados com sua configuração.** As chaves podem ser extraídas dos aplicativos. Uma instalação serve a um único usuário e ao seu próprio celular.

- **Pedido** envia o áudio do relógio pelo Zepp ao servidor privado. O servidor transcreve com faster-whisper e envia o texto ao provedor configurado via Hermes. A leitura da resposta usa outra sessão de voz.
- **Ao vivo** usa a sessão de voz do provedor. Áudio e transcrições podem passar pelo serviço externo. Uma conexão privada com o servidor não torna a conversa totalmente local.
- **Armazenamento** — a lista no relógio é temporária. O serviço mantém pedidos e respostas em memória por períodos curtos. O Zepp, o Android e os provedores podem aplicar regras próprias de cache e retenção.
- **Rede** — use Tailscale com acesso restrito ao celular. Não exponha o serviço por proxy público. A chave incluída nos clientes complementa o filtro por IP. Proteja o aparelho e os arquivos de compilação.
- **Em caso de perda** — bloqueie o aparelho na rede, pare o servidor, regenere as chaves com `--rotate`, substitua o token do servidor e reinstale os aplicativos. Apagar arquivos do Git não revoga chaves.

Ao relatar uma falha, informe a versão, o modelo do relógio e os passos para reproduzir com dados fictícios. Omita áudios pessoais, imagens com códigos, endereços, chaves e registros completos. Evite publicar detalhes de uma vulnerabilidade explorável em uma issue aberta.

Antes de cada envio, confira o destino e os arquivos selecionados. Execute `python tools/check_release.py` após adicionar os arquivos ao índice do Git. Essa verificação local cobre padrões conhecidos e tipos de arquivo. Revise também as mudanças manualmente.
