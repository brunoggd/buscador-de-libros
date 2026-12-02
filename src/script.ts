const contenedor_resultado = document.getElementById('results') as HTMLDivElement;

const contenedor_contenido = document.getElementById('content') as HTMLDivElement;

const contenedor_app_status = document.getElementById('app-status-container') as HTMLDivElement;

const entrada_texto = document.getElementById('input-text') as HTMLInputElement;

const boton_buscar = document.getElementById('search-button') as HTMLButtonElement;

const boton_anterior = document.getElementById('before-button') as HTMLButtonElement;

const boton_siguiente = document.getElementById('next-button') as HTMLButtonElement;

const indice_pagina = document.getElementById('page-index') as HTMLSpanElement;

contenedor_app_status.style.display = 'flex';
contenedor_resultado.style.display = 'none';

function truncate(text: string, max: number): string {
    if (text.length <= max) return text;

    return text.slice(0, max).trimEnd() + '...';
}

function joinList<T>(items: T[], max: number): string {
    if (items.length === 0) return 'Sin información';

    const visible = items.slice(0, max);

    const remaining = items.length - max;

    const base = visible.join(', ');

    return remaining > 0 ? `${base} y ${remaining} más` : base;
}

async function tryCatch<T>(
    fn: () => Promise<T>
): Promise<[T | null, Error | null]> {
    try {
        const data = await fn();
        return [data, null];
        
    } catch (error) {
        const error_ = error instanceof Error ? error: new Error(String(error));
        return [null, error_];
    }
}

interface BookDoc {
    key: string;
    title: string;
    author_name?: string[];
    first_publish_year?: number;
    cover_i?: number;
    subject?: string[];
    language?: string[];
    publisher?: string[];
    number_of_pages_median?: number;
    ratings_average?: number;
}

interface Book {
    id: string;
    title: string;
    authors: string[];
    year: number | null;
    coverUrl: string | null;
    subjects: string[];
    languages: string[];
    publishers: string[];
    rating: number | null;
    pages: number | null;
}

interface RespuestaAPI<T> {
    numFound: number;
    docs: T[];
}

interface AppState {
    query: string;
    books: Book[];
    isLoading: boolean;
    error: string | null;
    totalResults: number;
    selectedBook: Book | null;
}

const state: AppState = {
    query: '',
    books: [],
    isLoading: false,
    error: null,
    totalResults: 0,
    selectedBook: null
}

abstract class BaseService {
    private readonly baseURL: string;

    constructor(baseURL: string) {
        this.baseURL = baseURL;
    }

    protected buildURL(endpoint: string, params: Record<string, string>): string {
        const url = new URL(`${this.baseURL}${endpoint}`);

        Object.entries(params).forEach(([key,val]) => {
            url.searchParams.append(key,val);
        });

        return url.toString();
    }

    protected abstract fetchData<T>(endpoint: string): Promise<T>;
}

class BookService extends BaseService {
    public static instance: BookService;

    constructor() {
        super('https://openlibrary.org');
    }

    public static getInstance(): BookService {
        if (!BookService.instance) {
            BookService.instance = new BookService();
        }

        return BookService.instance;
    }

    protected async fetchData<T>(endpoint: string): Promise<T> {
        try {
            const response: Response = await fetch(endpoint);

            if (!response.ok) {
                throw new Error(`Error ${response.status}: ${response.statusText}`);
            }

            return response.json() as Promise<T>;

        } catch (error) {
            if (error instanceof Error) {
                console.error(`Error: ${error.message}`);
            }

            throw error;
        }
    }

    public async searchPage(query: string, page: number, limit: number = 10): Promise<{books: Book[], numFound: number}> {
        const url = this.buildURL('/search.json', {
            q: query,
            page: page.toString(),
            limit: limit.toString(),
            fields: 'key, title, author_name, first_publish_year, cover_i, subject, language, publisher, number_of_pages_median, ratings_average'
        });

        const data = await this.fetchData<RespuestaAPI<BookDoc>>(url);

        return {
            books: data.docs.map(doc => this.mapToBook(doc)),
            numFound: data.numFound
        }
    }

    public async getBooksByAuthor(author: string, page: number, limit: number): Promise<Book[]> {
        const url = this.buildURL('/search.json', {
            author: author,
            page: page.toString(),
            limit: limit.toString(),
            fields: 'key, title, author_name, first_publish_year, cover_i, subject, language, publisher, number_of_pages_median, ratings_average'
        });

        const data = await this.fetchData<RespuestaAPI<BookDoc>>(url);

        return data.docs.map(doc => this.mapToBook(doc));
    }

    private mapToBook(book: BookDoc): Book {
        return {
            id: book.key,
            title: book.title,
            authors: book.author_name ?? ['Autor desconocido'],
            year: book.first_publish_year ?? null,
            coverUrl: book.cover_i ? `https://covers.openlibrary.org/b/id/${book.cover_i}-M.jpg` : null,
            subjects: book.subject ?? [],
            languages: book.language ?? [],
            publishers: book.publisher ?? [],
            rating: book.ratings_average ?? null,
            pages: book.number_of_pages_median ?? null
        }
    }
}

const template_bookcard = document.createElement('template');

template_bookcard.innerHTML = `
<style>
    .book-card {
        display: flex;
        flex-direction: column;
        justify-content: center;
        align-items: center;
        text-align: center;
        overflow: auto;
        overflow-x: hidden;
        gap: 10px;
        width: 25vw;
        height: 60vh;
        background-color: rgb(90, 181, 181);
        border: 2px solid cadetblue;
        border-radius: 15px;
        transition: all 0.5s;
    }

    .book-card:hover {
        transform: translateY(-3px);
        background-color: rgb(50, 104, 104);
        color: white;
        text-shadow: 0 0 5px white;
        cursor: pointer;
    }

    .subjects {
        display: flex;
        flex-direction: row;
        justify-content: center;
        align-items: center;
        text-align: center;
        gap: 10px;
        width: 85%;
        height: 10%;
    }

    .badge {
        padding: 5px;
        border-radius: 10px;
        background-color: cadetblue;
        color: white;
    }

    img {
        width: 50%;
        height: 50%;
        border-radius: 10px;
    }
</style>

<div class="book-card" id="book-card"></div>`;

class BookCard extends HTMLElement {
    static get observedAttributes(): string[] {
        return ['title', 'author', 'year', 'cover'];
    }

    private readonly shadow: ShadowRoot;
    private _book: Book | null = null;

    private container: HTMLDivElement;

    constructor() {
        super();

        this.shadow = this.attachShadow({mode: 'open'});
        this.shadow.appendChild(template_bookcard.content.cloneNode(true));

        this.container = this.shadow.getElementById('book-card') as HTMLDivElement;
    }

    public setBook(book: Book): void {
        this._book = book;
    }

    connectedCallback(): void {
        console.log('Elemento insertado en el DOM');

        this.shadow.host.addEventListener('click', () => {
            this.dispatchEvent(new CustomEvent('book:selected', {
                detail: this._book,
                bubbles: true,
                composed: true
            }));
        });

        this.render();
    }

    disconnectedCallback(): void {
        console.log('Elemento eliminado del DOM');
    }

    attributeChangedCallback(nombre: string | null, anterior: string | null, nuevo: string | null): void {
        console.log(`El atributo ${nombre} ha cambiado de ${anterior} a ${nuevo}`);

        this.render();
    }

    render() {
        const title = this.getAttribute('title') || '';
        const author = this.getAttribute('author') || '';
        const year = this.getAttribute('year') || '';
        const cover = this.getAttribute('cover') || '';

        this.container.innerHTML = `
        <span>Libro: ${this.escapeHTML(title)}</span>
        <span>Autor/es: ${this.escapeHTML(author)}</span>
        <span>Año de publicación: ${this.escapeHTML(year)}</span>
        <img src="${cover ? this.escapeHTML(cover) : '/img/no-cover.png'}" alt="portada.jpg" loading="lazy">
        `;
    }

    private escapeHTML(text: string): string {
        const div = document.createElement('div');
        div.textContent = text;

        return div.innerHTML;
    }

    private renderSubjects(): string {
        return this._book?.subjects.slice(0, 3).map(subject => `<span class="badge">${this.escapeHTML(subject)}</span>`).join('') ?? '';
    }
}

customElements.define('book-card', BookCard);

const template_bookdetail = document.createElement('template');

template_bookdetail.innerHTML = `
<style>
    .book-detail {
        display: none;
        flex-direction: column;
        justify-content: center;
        align-items: center;
        text-align: center;
        overflow: auto;
        overflow-x: hidden;
        gap: 10px;
        width: 35vw;
        height: 80vh;
        background-color: rgb(45, 140, 140);
    }

    .button {
        padding: 15px;
        border: 2px solid rgb(2, 137, 137);
        border-radius: 10px;
        outline: none;
        transition: all 0.5s;
    }

    .button:hover {
        transform: translateY(-3px);
        box-shadow: 0 3px 0 0 rgb(2, 137, 137);
        background-color: rgb(214, 223, 223);
        cursor: pointer;
    }

    img {
        width: 35%;
        height: 35%;
        border-radius: 10px;
    }
</style>

<div class="book-detail" id="book-detail"></div>
`;

class BookDetail extends HTMLElement {
    static get observedAttributes(): string[] {
        return ['title', 'author', 'year', 'subject', 'language', 'publisher', 'rating', 'cover', 'page'];
    }

    private readonly shadow: ShadowRoot;

    private container: HTMLDivElement;

    constructor() {
        super();

        this.shadow = this.attachShadow({mode: 'open'});
        this.shadow.appendChild(template_bookdetail.content.cloneNode(true));

        this.container = this.shadow.getElementById('book-detail') as HTMLDivElement;
    }

    connectedCallback(): void {
        console.log('Elemento insertado en el DOM');

        this.render();
    }

    disconnectedCallback(): void {
        console.log('Elemento eliminado del DOM');
    }

    attributeChangedCallback(nombre: string | null, anterior: string | null, nuevo: string | null): void {
        console.log(`El atributo ${nombre} ha cambiado de ${anterior} a ${nuevo}`);

        this.render();
    }

    render() {
        const title = this.getAttribute('title') || '';
        const author = this.getAttribute('author') || '';
        const year = this.getAttribute('year') || '';
        const subject = this.getAttribute('subject') || '';
        const language = this.getAttribute('language') || '';
        const publisher = this.getAttribute('publisher') || '';
        const rating = this.getAttribute('rating') || '';
        const cover = this.getAttribute('cover') || '';
        const page = this.getAttribute('page') || '';

        this.container.innerHTML = `
        <span>Libro: ${title}</span>
        <span>Autor/es: ${author}</span>
        <span>Año de publicación: ${year}</span>
        <span>Temas: ${subject}</span>
        <span>Lenguajes: ${language}</span>
        <span>Editoriales: ${publisher}</span>
        <span>Rating: ${rating}</span>
        <img src="${cover}" alt="portada.jpg" loading="lazy">
        <span>Páginas: ${page}</span>
        <button class="button" id="close-button">Cerrar Detalle</button>
        `;

        this.attachEvents();
    }

    public show(book: Book): void {
        if (book) {
            this.container.style.display = 'flex';

            this.setAttribute('title', truncate(book.title, 50) || 'No encontrado');
            this.setAttribute('author', joinList(book.authors, 3) || 'No encontrados');
            this.setAttribute('year', book.year?.toString() || 'No encontrado');
            this.setAttribute('subject', joinList(book.subjects, 3) || 'No encontrados');
            this.setAttribute('language', joinList(book.languages, 3) || 'No encontrados');
            this.setAttribute('publisher', joinList(book.publishers, 3) || 'No encontrados');
            this.setAttribute('rating', book.rating?.toString() || 'No encontrado');
            this.setAttribute('cover', book.coverUrl || '');
            this.setAttribute('page', book.pages?.toString() || 'No encontradas');

        } else {
            this.hide();
        }
    }

    public hide(): void {
        this.container.style.display = 'none';
    }

    private attachEvents(): void {
        const boton_cerrar = this.shadow.getElementById('close-button') as HTMLButtonElement;

        boton_cerrar.addEventListener('click', () => {
            this.hide();

            state.selectedBook = null;
        })
    }
}

customElements.define('book-detail', BookDetail);

const bookdetail = document.createElement('book-detail') as BookDetail;

type TipoAppState = 'idle' | 'loading' | 'error' | 'empty';

const template_app_status = document.createElement('template');

template_app_status.innerHTML = `
<style>
    .app-status {
        display: flex;
        flex-direction: column;
        justify-content: center;
        align-items: center;
        text-align: center;
        flex-wrap: wrap;
        overflow: auto;
        overflow-x: hidden;
        width: 100%;
        height: 25vh;
    }

    .spinner {
        width: 25px;
        height: 25px;
        border: 5px solid white;
        border-top: 5px solid cadetblue;
        border-radius: 50%;
        animation: spin 1s linear infinite;
    }

    @keyframes spin {
        0% {transform: rotate(0deg)}
        100% {transform: rotate(360deg)}
    }

    .error {
        color: red;
        font-weight: bold;
    }
</style>

<div class="app-status" id="app-status"></div>`;

class AppStatus extends HTMLElement {
    static get observedAttributes(): string[] {
        return ['state', 'message'];
    }

    private readonly shadow: ShadowRoot;

    private _state: TipoAppState = 'idle';
    private _message: string | null = '';

    private container: HTMLDivElement;

    constructor() {
        super();

        this.shadow = this.attachShadow({mode: 'open'});
        this.shadow.appendChild(template_app_status.content.cloneNode(true));

        this.container = this.shadow.getElementById('app-status') as HTMLDivElement;
    }

    connectedCallback(): void {
        console.log('Elemento insertado en el DOM');

        this.render();
    }

    disconnectedCallback(): void {
        console.log('Elemento eliminado del DOM');
    }

    attributeChangedCallback(nombre: string | null, anterior: string | null, nuevo: string | null): void {
        if (nombre === 'state') {
            this._state = nuevo as TipoAppState;
        }

        if (nombre === 'message') {
            this._message = nuevo;
        }

        this.render();
    }

    render() {
        let content: string = '';

        if (this._state === 'idle') {
            content = `<span>Tu puente hacia el mundo de la literatura, inicia una búsqueda para encontrar algo interesante.</span>`
        }

        if (this._state === 'loading') {
            content = `<div class="spinner"></div>`
        }

        if (this._state === 'error') {
            content = `<div class="error">${this._message}</div>`
        }

        if (this._state === 'empty') {
            content = `<span>No se han encontrado libros :(</span>`
        }

        this.container.innerHTML = content;
    }
}

customElements.define('app-status', AppStatus);

const app_status = document.createElement('app-status') as AppStatus;

contenedor_app_status.appendChild(app_status);

function updateStatus(new_state: string, message?: string): void {
    app_status.setAttribute('state', new_state);

    contenedor_app_status.style.display = 'flex';
    contenedor_resultado.style.display = 'none';

    if (message) {
        app_status.setAttribute('message', message);
    }
}

let pagina_actual: number = 1;
let paginas_totales: number = 0;
let limit: number = 60;

function CargarLibros(): void {
    contenedor_app_status.style.display = 'none';
    contenedor_resultado.style.display = 'flex';

    contenedor_resultado.innerHTML = '';

    state.books.forEach(libro => {
        const bookcard = document.createElement('book-card') as BookCard;

        bookcard.setAttribute('title', truncate(libro.title, 50) || 'No encontrado');
        bookcard.setAttribute('author', joinList(libro.authors, 3) || 'No encontrados');
        bookcard.setAttribute('year', libro.year?.toString() || 'No encontrado');
        bookcard.setAttribute('cover', libro.coverUrl || '');

        bookcard.setBook(libro);

        contenedor_resultado.appendChild(bookcard);
    });

    indice_pagina.textContent = `Página ${pagina_actual} de ${paginas_totales}`;
}

boton_buscar.addEventListener('click', async () => {
    state.query = entrada_texto.value;

    pagina_actual = 1;

    bookdetail.hide();

    updateStatus('loading');
    state.isLoading = true;

    const [resultado, error] = await tryCatch(() => BookService.getInstance().searchPage(state.query, pagina_actual, limit));

    if (error) {
        state.error = error.message;
        updateStatus('error', state.error);
        return;
    }

    state.books = resultado?.books ?? [];
    state.totalResults = resultado?.numFound ?? 0;

    if (state.books.length === 0) {
        updateStatus('empty');
        return;
    }

    paginas_totales = Math.ceil(state.totalResults / limit);

    CargarLibros();
});

boton_anterior.addEventListener('click', async () => {
    if (pagina_actual > 1) {
        pagina_actual --;

        bookdetail.hide();

        updateStatus('loading');
        state.isLoading = true;

        const [resultado, error] = await tryCatch(() => BookService.getInstance().searchPage(state.query, pagina_actual, limit));

        if (error) {
            state.error = error.message;
            updateStatus('error', state.error);
            return;
        }

        state.books = resultado?.books ?? [];
        state.totalResults = resultado?.numFound ?? 0;

        if (state.books.length === 0) {
            updateStatus('empty');
            return;
        }

        paginas_totales = Math.ceil(state.totalResults / limit);

        CargarLibros();
    }
});

boton_siguiente.addEventListener('click', async () => {
    if (pagina_actual < paginas_totales) {
        pagina_actual ++;

        bookdetail.hide();

        updateStatus('loading');
        state.isLoading = true;

        const [resultado, error] = await tryCatch(() => BookService.getInstance().searchPage(state.query, pagina_actual, limit));

        if (error) {
            state.error = error.message;
            updateStatus('error', state.error);
            return;
        }

        state.books = resultado?.books ?? [];
        state.totalResults = resultado?.numFound ?? 0;

        if (state.books.length === 0) {
            updateStatus('empty');
            return;
        }

        paginas_totales = Math.ceil(state.totalResults / limit);

        CargarLibros();
    }
});

document.addEventListener('book:selected', (e: Event) => {
    const { detail } = e as CustomEvent<Book>;

    state.selectedBook = detail;

    bookdetail.show(state.selectedBook);

    contenedor_contenido.appendChild(bookdetail);
})