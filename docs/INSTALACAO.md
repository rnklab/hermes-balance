# Do simulador ao relógio

A prévia visual e os testes locais funcionam sem Hermes. Para uma instalação real, use um ambiente de desenvolvimento separado. Os aparelhos precisam conseguir alcançar o servidor pela rede privada. Não abra portas públicas.

## 1. Separar o ambiente

- **Relógio** — Amazfit Balance original, tela de 480 × 480, com Zepp no Android. Cadastre seu aplicativo no [console da Zepp](https://console.zepp.com/) e reserve o seu próprio App ID.
- **Computador de compilação** — Node.js 24 e [Zeus CLI](https://docs.zepp.com/docs/guides/tools/cli/) 1.10.3. O auxiliar Android utiliza JDK 21, Gradle 9.4.1, Android SDK 37 e Android 12 ou superior.
- **Servidor** — Linux, Tailscale, FFmpeg, Python e uma instalação própria do [Hermes Agent](https://github.com/NousResearch/hermes-agent). O projeto de origem usou como referência o Hermes 1.0.4. A integração depende de módulos internos e pode exigir ajustes entre versões.
- **Conta e voz** — configure no Hermes um perfil separado chamado `elo`, com o provedor de texto `openai-codex` e acesso compatível a GPT-Live por assinatura. O código recusa credenciais alternativas. Disponibilidade e consumo dependem da conta e do serviço.

Use só um celular autorizado na rede Tailscale para o piloto. Restrinja o acesso à porta TCP 18473 a esse aparelho.

## 2. Gerar as configurações privadas

Na raiz, substitua os argumentos entre sinais de menor e maior pelos seus próprios dados.

```console
python tools/configure.py --server <IPv4-Tailscale-do-servidor> --app-id <seu-ID-Zepp>
```

O programa gera duas chaves aleatórias independentes. Uma autoriza o acesso ao servidor e a outra protege o controle local do auxiliar Android. A configuração de rede Android permite HTTP somente para o servidor indicado. O tráfego entre os aparelhos depende do túnel Tailscale.

Os arquivos gerados são ignorados pelo Git. Copie apenas **.local/server.token** ao servidor por um canal privado, com acesso de leitura limitado ao usuário do serviço. Nunca use uma chave do Hermes como chave dos aplicativos. A opção `--rotate` substitui os arquivos existentes e exige atualizar o servidor e recompilar os clientes.

## 3. Preparar o servidor

Copie a pasta `server/` e o arquivo `requirements-test.txt` para o servidor. Use um ambiente separado com os módulos do Hermes disponíveis. Instale as dependências de áudio e o transcritor de acordo com as versões compatíveis com o seu Hermes.

```sh
python -m pip install -r requirements-test.txt
python -m pip install faster-whisper
python -c "from faster_whisper.utils import download_model; download_model('small', output_dir='server/whisper-small')"
```

O modelo é baixado na preparação. A transcrição de Pedido procura os arquivos locais em `server/whisper-small/`. Ajuste os caminhos à sua máquina. O perfil precisa terminar em `/profiles/elo`. Defina o **IP do celular** na variável ELO_PHONE.

```sh
export HERMES_HOME="$HOME/.hermes/profiles/elo"
export ELO_KEY_FILE="$HOME/.config/elo/server.token"
export ELO_PHONE="<IPv4-Tailscale-do-celular>"
chmod 600 "$ELO_KEY_FILE"
python -c "from speech.voice import live; from agent.auxiliary_client import CodexAuxiliaryClient; from hermes_cli.config import load_config_readonly"
python server/service.py
```

O servidor procura a interface Tailscale e confere se o endereço autorizado corresponde a um dispositivo Android. Todas as rotas, inclusive `/health`, requerem autorização. Se uma importação falhar, confira o ambiente do Hermes antes de iniciar o serviço. O teste de importação não valida acesso ao provedor de voz.

## 4. Compilar e instalar

Na raiz do projeto com os arquivos locais já gerados, execute

```sh
cd zepp-app
npm ci
npx --yes --package @zeppos/zeus-cli@1.10.3 zeus build
cd ..
```

O alvo do manifesto é o Balance. Para testar no relógio, use sua conta de desenvolvedor e o fluxo de prévia do Zeus com o Zepp. Confira o ID do aplicativo antes de instalar para evitar sobrescrever outro projeto. Guarde o pacote gerado em privado.

O modo **Ao vivo → POCO** usa o auxiliar Android. Com o SDK localizado por ANDROID_HOME, execute

```console
gradle -p android assembleDebug
```

Instale o APK de depuração apenas no seu celular, abra **Elo Live** e toque em **Preparar o POCO**. O auxiliar usa um identificador de aplicativo separado e a porta local 18474. Desligue qualquer versão anterior do auxiliar antes do teste. O botão de diagnóstico por frase gravada só aparece se você fornecer a própria amostra local. O uso normal dispensa essa amostra.

## 5. Validar no pulso

1. Faça uma pergunta curta e sem dados pessoais. Verifique se houve uma única resposta, com final audível.
2. Teste o cancelamento e confirme que o microfone parou. Teste Auto e uma pausa curta no meio da frase.
3. Faça duas perguntas seguidas em Ao vivo no Balance e confira a ordem em Texto. Encerre a chamada.
4. Se instalou o auxiliar, repita usando o celular. Confira o indicador de microfone após encerrar.
5. Desconecte a rede e confirme que o erro aparece. A tentativa não deve iniciar uma conversa com outro serviço.

Essa sequência ainda precisa ser executada em hardware com a edição para distribuição.

## 6. Comparar a espera

O objetivo é medir o intervalo entre o fim da fala da pessoa e o primeiro som audível da resposta. A animação do Elo, a primeira legenda e o início do processamento do servidor são eventos diferentes. Os GIFs do README usam tempos de exibição escolhidos para facilitar a leitura.

1. Teste primeiro em ambiente silencioso, com a mesma rede e o mesmo volume de reprodução. Anote o modelo, o firmware, a versão do Zepp e se o telefone está bloqueado.
2. Faça uma pergunta curta e fictícia, como “Quanto é sete mais cinco?”. Alterne **Ao vivo → Balance** e **Ao vivo → POCO**. Na rota Balance, registre se esperou a pausa ou se tocou em **Enviar**. Mantenha esses resultados separados.
3. Use um cronômetro ou uma gravação local de teste para identificar o fim da pergunta e o primeiro som da resposta. Se gravar, use apenas sua própria fala de teste e não publique o áudio. Registre falhas e cortes mesmo quando não conseguir calcular o tempo.
4. Repita pelo menos três vezes por rota. Anote a primeira pergunta de cada sessão separadamente, pois a abertura da conexão pode aumentar a espera. Se possível, repita com o celular bloqueado e depois com outra rede.

| Rota | Como terminou a fala | Primeira pergunta | Perguntas seguintes | Cortes ou falhas |
| --- | --- | --- | --- | --- |
| Balance | Enviar | — | — | — |
| Balance | Pausa automática | — | — | — |
| POCO | Detecção da fala | — | — | — |

Se a resposta apareceu escrita, mas o som falhou, confirme se a mensagem ficou disponível em **Texto**. Em Pedido, respostas com mais de 500 bytes em UTF-8 ficam apenas no histórico de texto. Em seguida, toque em **Encerrar** se a conversa ainda estiver ativa e confira se o indicador do microfone desapareceu.

[Voltar à apresentação do Elo](../README.md)
