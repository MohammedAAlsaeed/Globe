<?php

namespace App\Http\Requests;

use App\Support\LineRules;
use App\Support\ShapeRules;
use App\Support\TextRules;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Validator;

/**
 * A request carrying a map document. The document is taken from the raw
 * body and re-encoded from objects (not PHP arrays), so it is stored exactly
 * as the editor sent it — an empty `{}` stays an object.
 *
 * Its outline is checked here, plus every Line Tool line and Text Tool
 * text (see LineRules, TextRules — both are measured to be drawn, so broken
 * ones are refused up front); the rest is the user's own data, which the
 * editor validates fully when it loads it.
 */
abstract class MapDocumentRequest extends FormRequest
{
    private ?string $documentJson = null;

    protected function documentRules(bool $required): array
    {
        return [
            'document' => [$required ? 'required' : 'sometimes', 'array'],
            'document.layers' => ['present', 'array', 'max:100'],
            // Layer folders (the editor's layers/folders.ts puts right ones that
            // are missing or go round).
            'document.folders' => ['sometimes', 'array', 'list', 'max:100'],
            'document.folders.*' => ['array:id,name,parent,visible,locked,opacity,above'],
            'document.folders.*.id' => ['required', 'string', 'max:64', 'distinct:strict'],
            'document.folders.*.name' => ['present', 'nullable', 'string', 'max:60'],
            'document.folders.*.parent' => ['sometimes', 'string', 'max:64'],
            'document.folders.*.above' => ['sometimes', 'nullable', 'string', 'max:64'],
            'document.folders.*.visible' => ['required', 'boolean:strict'],
            'document.folders.*.locked' => ['required', 'boolean:strict'],
            'document.folders.*.opacity' => ['required', 'numeric', 'between:0,1'],
            // Which names the map shows (the editor's text/names.ts).
            'document.names' => ['sometimes', 'array:byZoom,avoid,detail'],
            'document.names.byZoom' => ['required_with:document.names', 'boolean:strict'],
            'document.names.avoid' => ['required_with:document.names', 'boolean:strict'],
            'document.names.detail' => ['required_with:document.names', 'numeric', 'between:1,4'],
            // How the map is printed as a globe (the editor's globe/guides.ts):
            // the print studio's own limits, since it is handed over as is.
            'document.globe' => ['sometimes', 'array:gores,offset,fit'],
            'document.globe.gores' => ['required_with:document.globe', 'integer', 'between:6,72', 'multiple_of:2'],
            'document.globe.offset' => ['required_with:document.globe', 'numeric', 'between:-180,180'],
            'document.globe.fit' => ['required_with:document.globe', 'in:contain,stretch'],
        ];
    }

    public function after(): array
    {
        return [function (Validator $validator) {
            if (! $this->has('document')) {
                return;
            }
            $raw = json_decode($this->getContent(), false, 512, JSON_BIGINT_AS_STRING);
            $json = json_encode(
                $raw->document ?? null,
                JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_PRESERVE_ZERO_FRACTION,
            );
            if ($json === false || ! is_object($raw->document ?? null)) {
                $validator->errors()->add('document', 'The document must be a JSON object.');

                return;
            }
            if (strlen($json) > config('idrisi.maps.max_document_bytes')) {
                $validator->errors()->add('document', 'The map document is too large.');

                return;
            }
            $document = $this->input('document');
            if (($error = LineRules::documentError($document) ?? TextRules::documentError($document) ?? ShapeRules::documentError($document)) !== null) {
                $validator->errors()->add('document', $error);

                return;
            }
            $this->documentJson = $json;
        }];
    }

    /** The validated document as a JSON string (null when not sent). */
    public function documentJson(): ?string
    {
        return $this->documentJson;
    }
}
