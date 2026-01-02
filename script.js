const canvas = document.getElementById('gameCanvas');
const ctx = canvas.getContext('2d');
const myIdSpan = document.getElementById('my-id');
const connectedPlayersSpan = document.getElementById('connected-players');
const myColorDisplay = document.getElementById('my-color-display');
const connectButton = document.getElementById('connect-button');
const messageElement = document.getElementById('message');

let peer; // Seu objeto PeerJS
let myId = null; // Seu ID de usuário
const connections = {}; // Armazena as conexões abertas
const colors = ['red', 'blue', 'green', 'purple', 'orange', 'black'];
let myColor = '';
let isDrawing = false;
let lastX = 0;
let lastY = 0;

// --- Funções de Inicialização e Conexão ---

function initializePeer() {
    // Gerar um ID aleatório para cada jogador
    myId = 'player_' + Math.random().toString(36).substr(2, 9);
    peer = new Peer(myId); // Cria uma nova instância PeerJS com um ID único

    myIdSpan.textContent = myId;
    myColor = assignRandomColor();
    myColorDisplay.style.backgroundColor = myColor;
    messageElement.textContent = `Seu ID é ${myId}. Compartilhe a URL com amigos e clique em Conectar-se.`;

    // Evento quando o peer está pronto para uso
    peer.on('open', (id) => {
        console.log('Meu ID Peer é:', id);
        messageElement.textContent = 'Aguardando outros jogadores...';
        // Desabilitar o botão de conectar para não duplicar o processo
        connectButton.disabled = false;
    });

    // Evento quando uma nova conexão é recebida de outro jogador
    peer.on('connection', (conn) => {
        console.log('Conexão recebida de:', conn.peer);
        setupConnection(conn);
    });

    // Erros
    peer.on('error', (err) => {
        console.error('Erro PeerJS:', err);
        messageElement.textContent = `Erro: ${err.message}. Tente recarregar a página.`;
    });

    peer.on('disconnected', () => {
        console.warn('Conexão PeerJS desconectada. Tentando reconectar...');
        messageElement.textContent = 'Conexão perdida. Tentando reconectar...';
        // Você pode adicionar uma lógica de reconexão aqui se precisar.
    });
}

function assignRandomColor() {
    const availableColors = colors.filter(color => {
        // Verifica se a cor já está em uso por alguém conectado
        for (const id in connections) {
            if (connections[id].remoteColor === color) {
                return false;
            }
        }
        return true;
    });
    // Se não houver cores disponíveis, apenas pega uma aleatória (improvável em 3 jogadores)
    return availableColors.length > 0 ? availableColors[Math.floor(Math.random() * availableColors.length)] : colors[0];
}

// Conecta-se a um ID específico de outro jogador
function connectToPeer(remoteId) {
    if (remoteId === myId || connections[remoteId]) {
        return; // Não conecta consigo mesmo ou com quem já está conectado
    }
    const conn = peer.connect(remoteId);
    setupConnection(conn);
}

// Configura uma conexão (seja ela iniciada ou recebida)
function setupConnection(conn) {
    conn.on('open', () => {
        console.log('Conexão aberta com:', conn.peer);
        connections[conn.peer] = conn; // Adiciona a conexão à lista
        updateConnectedPlayersCount();
        messageElement.textContent = `Conectado a ${conn.peer}. Enviando seu ID e cor.`;

        // Envia o próprio ID e cor para o novo jogador
        conn.send({ type: 'init', id: myId, color: myColor });

        // Envia o próprio ID e cor para TODOS os outros jogadores já conectados
        // Isso garante que novos jogadores saibam quem já está na sala
        for (const otherPeerId in connections) {
            if (otherPeerId !== conn.peer) {
                connections[otherPeerId].send({ type: 'new_player_info', id: myId, color: myColor });
                // E também informa o novo jogador sobre os outros já existentes
                conn.send({ type: 'new_player_info', id: otherPeerId, color: connections[otherPeerId].remoteColor });
            }
        }
    });

    conn.on('data', (data) => {
        // console.log('Dados recebidos de:', conn.peer, data);
        if (data.type === 'draw') {
            drawRemoteLine(data.x0, data.y0, data.x1, data.y1, data.color);
        } else if (data.type === 'init') {
            // Este é o primeiro contato. O outro jogador está te enviando o ID e a cor dele.
            console.log(`Recebido INIT de ${data.id} com cor ${data.color}`);
            connections[conn.peer].remoteColor = data.color; // Armazena a cor do jogador remoto
            messageElement.textContent = `Conectado a ${conn.peer} (${data.color}).`;

            // Agora, você envia sua informação de volta para ele, se ainda não o fez.
            // (Isso é para garantir que a comunicação seja bidirecional e que todos saibam de todos)
            if (!connections[conn.peer].sentMyInfo) {
                 conn.send({ type: 'init_response', id: myId, color: myColor });
                 connections[conn.peer].sentMyInfo = true;
            }

            // Avisa a todos os outros jogadores sobre o novo jogador
            for (const otherPeerId in connections) {
                if (otherPeerId !== conn.peer) {
                    connections[otherPeerId].send({ type: 'new_player_info', id: conn.peer, color: data.color });
                }
            }

        } else if (data.type === 'init_response') {
             // O outro jogador respondeu com o ID e a cor dele
             console.log(`Recebido INIT_RESPONSE de ${data.id} com cor ${data.color}`);
             connections[conn.peer].remoteColor = data.color;
        } else if (data.type === 'new_player_info') {
            // Um jogador existente está me informando sobre um novo jogador na sala
            console.log(`Informação de novo jogador recebida: ${data.id} (${data.color})`);
            // Se eu ainda não estou conectado a esse jogador, tento me conectar
            if (data.id !== myId && !connections[data.id]) {
                connectToPeer(data.id);
            }
            // Atualiza a cor se o jogador já estiver conectado mas a cor não foi definida
            if (connections[data.id] && !connections[data.id].remoteColor) {
                 connections[data.id].remoteColor = data.color;
            }
        }
    });

    conn.on('close', () => {
        console.log('Conexão fechada com:', conn.peer);
        delete connections[conn.peer];
        updateConnectedPlayersCount();
        messageElement.textContent = `Jogador ${conn.peer} desconectado.`;
    });

    conn.on('error', (err) => {
        console.error('Erro na conexão com', conn.peer, err);
        messageElement.textContent = `Erro na conexão com ${conn.peer}: ${err.message}`;
    });
}


function updateConnectedPlayersCount() {
    connectedPlayersSpan.textContent = Object.keys(connections).length;
}

// --- Funções de Desenho ---

function drawLine(x0, y0, x1, y1, color) {
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1, y1);
    ctx.strokeStyle = color;
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.closePath();
}

function drawRemoteLine(x0, y0, x1, y1, color) {
    drawLine(x0, y0, x1, y1, color);
}

function sendDrawData(x0, y0, x1, y1, color) {
    const data = {
        type: 'draw',
        x0: x0,
        y0: y0,
        x1: x1,
        y1: y1,
        color: color
    };
    for (const id in connections) {
        connections[id].send(data);
    }
}

// --- Eventos do Canvas ---

canvas.addEventListener('mousedown', (e) => {
    isDrawing = true;
    [lastX, lastY] = [e.offsetX, e.offsetY];
});

canvas.addEventListener('mousemove', (e) => {
    if (!isDrawing) return;
    drawLine(lastX, lastY, e.offsetX, e.offsetY, myColor);
    sendDrawData(lastX, lastY, e.offsetX, e.offsetY, myColor);
    [lastX, lastY] = [e.offsetX, e.offsetY];
});

canvas.addEventListener('mouseup', () => {
    isDrawing = false;
});

canvas.addEventListener('mouseout', () => {
    isDrawing = false;
});

// --- Início ---

// Ação do botão de conectar
connectButton.addEventListener('click', () => {
    connectButton.disabled = true; // Desabilita o botão para evitar cliques múltiplos

    // Solicita o ID dos outros jogadores (opcional, pode ser feito por um link ou manual)
    // Para simplificar, vou usar um mecanismo de auto-descoberta simples se eles usarem o mesmo URL
    // No entanto, para P2P "real" você precisa de um ID para se conectar.
    // Para este exemplo, a primeira pessoa que clica "inicia" e as outras se conectam a ela.
    // Em um jogo real, você teria um campo para digitar o ID do amigo ou um sistema de "lobby".

    messageElement.textContent = 'Tentando encontrar outros jogadores...';

    // Para simular 3 jogadores se encontrando:
    // 1. O primeiro jogador que clicar no botão vai simplesmente esperar.
    // 2. O segundo e terceiro jogadores precisarão do ID do primeiro para se conectar.
    //    Como isso é um exemplo P2P puro, não temos um servidor central para listar IDs.
    //    Por isso, na prática, você teria que compartilhar o ID (myId) com seus amigos,
    //    e eles usariam uma função como `connectToPeer('ID_DO_AMIGO')`.

    // Simplificação para este exemplo: O PeerJS lida com a parte de sinalização.
    // Quando você compartilha a URL, cada um terá um ID.
    // A ideia é que cada um que clicar no botão `Conectar-se ao Jogo`
    // vai inicializar seu próprio PeerJS e esperar ou tentar se conectar aos outros.
    // Para este exemplo, você precisará que **uma pessoa compartilhe seu ID** (ex: player_abc123)
    // e os outros dois *manualmente* chamem `connectToPeer('player_abc123')` no console do navegador,
    // OU o ideal é que todos carreguem a página e cada um clique no botão.
    // A troca de informações 'new_player_info' tentará conectar os peers entre si.

    // A maneira mais simples de testar isso é:
    // 1. Abra em 3 abas de navegador (ou 3 computadores).
    // 2. Em cada aba, clique no botão "Conectar-se ao Jogo".
    // 3. O PeerJS tentará estabelecer as conexões entre todos.
    //    Devido à natureza P2P, pode demorar um pouco para todos "se encontrarem"
    //    sem um servidor central que liste todos os IDs.
    //    A troca de `new_player_info` ajuda a descobrir os outros peers.
    
    // Para um teste mais rápido:
    // 1. Primeiro jogador abre, clica em conectar. Anota o ID.
    // 2. Segundo jogador abre, clica em conectar. Abre o console (F12) e digita:
    //    `connectToPeer('ID_DO_PRIMEIRO_JOGADOR')`
    // 3. Terceiro jogador faz o mesmo, conectando-se ao primeiro.
    //    Ou o segundo e terceiro se conectam entre si também.
    //    A lógica de `new_player_info` tenta automatizar isso após a primeira conexão.
});

initializePeer();

// Em um ambiente real, você pode ter um campo para o usuário digitar o ID do amigo
// e um botão para conectar:
/*
const remoteIdInput = document.createElement('input');
remoteIdInput.placeholder = 'ID do amigo';
document.getElementById('status').appendChild(remoteIdInput);

const connectToFriendButton = document.createElement('button');
connectToFriendButton.textContent = 'Conectar ao Amigo';
connectToFriendButton.addEventListener('click', () => {
    if (remoteIdInput.value) {
        connectToPeer(remoteIdInput.value);
        remoteIdInput.value = ''; // Limpa o campo
    }
});
document.getElementById('status').appendChild(connectToFriendButton);
*/