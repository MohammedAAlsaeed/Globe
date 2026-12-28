<?php

namespace Tests\Feature;

use App\Exceptions\ApiException;
use App\Models\Map;
use App\Models\User;
use App\Services\MapDocuments;
use App\Support\TextRules;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

class MapTest extends TestCase
{
    private function createMap(User $user, array $overrides = []): array
    {
        return $this->actingAs($user)->postJson('/api/v1/maps', $overrides + [
            'name' => 'World',
            'width' => 2048,
            'height' => 1536,
            'document' => $this->document(),
        ])->assertCreated()->json('data');
    }

    public function test_a_map_round_trips_exactly(): void
    {
        $user = User::factory()->create();
        $doc = $this->document(['coast' => (object) [], 'label' => 'مرسم الإدريسي']);
        $map = $this->actingAs($user)->postJson('/api/v1/maps', [
            'name' => 'World', 'width' => 2048, 'height' => 1536, 'document' => $doc,
        ])->assertCreated()
            ->assertJsonPath('data.revision', 1)
            ->assertJsonPath('data.name', 'World')
            ->json('data');

        $res = $this->getJson("/api/v1/maps/{$map['id']}")->assertOk();
        $body = json_decode($res->getContent());
        // Stored as sent: an empty object stays an object, Arabic as-is.
        $this->assertIsObject($body->document->coast);
        $this->assertSame('مرسم الإدريسي', $body->document->label);
        $this->assertStringContainsString('"coast":{}', $res->getContent());
        $this->assertSame($map['id'], $body->data->id);

        // Stored compressed, on the user's region disk.
        $stored = Map::find($map['id']);
        $this->assertSame('s3', $stored->disk);
        Storage::disk('s3')->assertExists($stored->document_path);
        $this->assertStringEndsWith('.json.gz', $stored->document_path);
    }

    public function test_documents_are_plain_gzip_files_and_read_either_way(): void
    {
        $user = User::factory()->create();
        $map = $this->createMap($user, ['document' => $this->document(['label' => 'one'])]);
        $path = Map::find($map['id'])->document_path;

        // A gzip file on disk.
        $this->assertStringStartsWith("\x1f\x8b", Storage::disk('s3')->get($path));

        // A file written with `Content-Encoding: gzip` (earlier versions) comes
        // back from S3 / R2 already decompressed by the HTTP client.
        Storage::disk('s3')->put($path, json_encode($this->document(['label' => 'two'])));
        $this->actingAs($user)->getJson("/api/v1/maps/{$map['id']}")
            ->assertOk()->assertJsonPath('document.label', 'two');
    }

    public function test_free_plan_allows_three_maps(): void
    {
        $user = User::factory()->create();
        foreach (range(1, 3) as $_) {
            $this->createMap($user);
        }
        $this->actingAs($user)->postJson('/api/v1/maps', [
            'name' => 'Fourth', 'width' => 1024, 'height' => 768, 'document' => $this->document(),
        ])->assertForbidden()
            ->assertJsonPath('code', 'plan_limit_reached')
            ->assertJsonPath('limit', 'maps')
            ->assertJsonPath('max', 3);

        $this->getJson('/api/v1/maps')->assertOk()
            ->assertJsonCount(3, 'data')
            ->assertJsonPath('limits.count', 3)
            ->assertJsonPath('limits.max', 3);

        // Deleting one frees a slot.
        $first = Map::query()->first();
        $this->deleteJson("/api/v1/maps/{$first->id}")->assertNoContent();
        $this->createMap($user);
    }

    public function test_paid_plans_raise_the_limit(): void
    {
        $user = $this->onPlan(User::factory()->create(), 'atlas');
        foreach (range(1, 5) as $_) {
            $this->createMap($user);
        }
        $this->getJson('/api/v1/maps')->assertJsonPath('limits.max', null);
    }

    public function test_saving_requires_the_current_revision(): void
    {
        $user = User::factory()->create();
        $map = $this->createMap($user);

        $this->putJson("/api/v1/maps/{$map['id']}", [
            'revision' => 1, 'name' => 'Renamed', 'document' => $this->document(['v' => 2]),
        ])->assertOk()->assertJsonPath('data.revision', 2)->assertJsonPath('data.name', 'Renamed');

        // Another device still on revision 1 can't overwrite revision 2.
        $this->putJson("/api/v1/maps/{$map['id']}", [
            'revision' => 1, 'document' => $this->document(['v' => 'stale']),
        ])->assertStatus(409)
            ->assertJsonPath('code', 'revision_conflict')
            ->assertJsonPath('current_revision', 2);

        $this->assertSame(2, json_decode($this->getJson("/api/v1/maps/{$map['id']}")->getContent())->document->v);
        // The earlier revision is kept for restore.
        $this->assertDatabaseHas('map_versions', ['map_id' => $map['id'], 'revision' => 1]);
    }

    public function test_a_save_sent_again_gets_its_own_result_not_a_conflict(): void
    {
        $user = User::factory()->create();
        $map = $this->createMap($user);
        $save = ['revision' => 1, 'save_id' => 'save-A', 'document' => $this->document(['v' => 2])];

        $this->actingAs($user)->putJson("/api/v1/maps/{$map['id']}", $save)
            ->assertOk()->assertJsonPath('data.revision', 2);
        // Its answer was lost; the editor sends the very same save again.
        $this->putJson("/api/v1/maps/{$map['id']}", $save)
            ->assertOk()->assertJsonPath('data.revision', 2);
        $this->assertSame(2, Map::find($map['id'])->revision);
        $this->assertSame(1, Map::find($map['id'])->versions()->count());

        // A different save based on the old revision is a conflict, which
        // names the save that made the current revision.
        $this->putJson("/api/v1/maps/{$map['id']}", ['save_id' => 'save-B'] + $save)
            ->assertStatus(409)->assertJsonPath('code', 'revision_conflict')
            ->assertJsonPath('current_revision', 2)->assertJsonPath('current_save_id', 'save-A');
        // So is the old save once a newer one has followed it.
        $this->putJson("/api/v1/maps/{$map['id']}", ['revision' => 2, 'save_id' => 'save-C', 'document' => $this->document()])
            ->assertOk()->assertJsonPath('data.revision', 3);
        $this->putJson("/api/v1/maps/{$map['id']}", $save)->assertStatus(409);
    }

    public function test_an_upload_sent_again_makes_no_second_map(): void
    {
        $user = User::factory()->create();
        $upload = ['name' => 'World', 'width' => 2048, 'height' => 1536, 'save_id' => 'new-1', 'document' => $this->document()];
        $first = $this->actingAs($user)->postJson('/api/v1/maps', $upload)->assertCreated()->json('data.id');
        $again = $this->postJson('/api/v1/maps', $upload)->assertCreated()->json('data.id');
        $this->assertSame($first, $again);
        $this->assertSame(1, Map::query()->where('user_id', $user->id)->count());

        // Even at the plan's limit, the same upload is still answered.
        foreach (range(1, 2) as $_) {
            $this->createMap($user);
        }
        $this->postJson('/api/v1/maps', $upload)->assertCreated()->assertJsonPath('data.id', $first);
        $this->postJson('/api/v1/maps', ['save_id' => 'new-2'] + $upload)->assertForbidden();
        // Another person's save ids are theirs alone.
        $this->actingAs(User::factory()->create())->postJson('/api/v1/maps', $upload)
            ->assertCreated()->assertJsonMissing(['id' => $first]);
    }

    public function test_the_revision_is_checked_under_the_lock(): void
    {
        // Two saves based on the same revision, the second arriving after the
        // first was written: the second must not replace the first.
        $user = User::factory()->create();
        $map = Map::find($this->createMap($user)['id']);
        $documents = app(MapDocuments::class);
        $documents->update($map, json_encode($this->document(['v' => 'first'])), [], 1, 'a');
        try {
            $documents->update($map, json_encode($this->document(['v' => 'second'])), [], 1, 'b');
            $this->fail('The second save should conflict.');
        } catch (ApiException $e) {
            $this->assertSame('revision_conflict', $e->errorCode);
        }
        $this->assertStringContainsString('"first"', $documents->read(Map::find($map->id)));
    }

    public function test_old_revisions_are_pruned(): void
    {
        config(['idrisi.maps.keep_versions' => 2]);
        $user = User::factory()->create();
        $map = $this->createMap($user);
        foreach (range(1, 4) as $rev) {
            $this->putJson("/api/v1/maps/{$map['id']}", ['revision' => $rev, 'document' => $this->document(['v' => $rev])])->assertOk();
        }
        $this->assertSame([3, 4], Map::find($map['id'])->versions()->orderBy('revision')->pluck('revision')->all());
        $this->assertCount(3, Storage::disk('s3')->files("maps/{$user->id}/{$map['id']}"));
    }

    public function test_maps_are_private(): void
    {
        $owner = User::factory()->create();
        $map = $this->createMap($owner);
        $intruder = User::factory()->create();

        $this->actingAs($intruder)->getJson("/api/v1/maps/{$map['id']}")->assertForbidden();
        $this->actingAs($intruder)->putJson("/api/v1/maps/{$map['id']}", ['revision' => 1, 'document' => $this->document()])->assertForbidden();
        $this->actingAs($intruder)->deleteJson("/api/v1/maps/{$map['id']}")->assertForbidden();
        $this->actingAs($intruder)->getJson('/api/v1/maps')->assertJsonCount(0, 'data');
    }

    public function test_document_validation(): void
    {
        $user = User::factory()->create();
        $this->actingAs($user)->postJson('/api/v1/maps', ['name' => 'X', 'width' => 10, 'height' => 100000, 'document' => 'nope'])
            ->assertUnprocessable()->assertJsonValidationErrors(['width', 'height', 'document']);
        $this->postJson('/api/v1/maps', ['name' => 'X', 'width' => 512, 'height' => 512, 'document' => ['no' => 'layers']])
            ->assertUnprocessable()->assertJsonValidationErrors(['document.layers']);

        config(['idrisi.maps.max_document_bytes' => 200]);
        $this->postJson('/api/v1/maps', ['name' => 'X', 'width' => 512, 'height' => 512, 'document' => $this->document(['pad' => str_repeat('x', 500)])])
            ->assertUnprocessable()->assertJsonValidationErrors(['document']);
    }

    public function test_the_globe_settings_follow_the_print_studios_limits(): void
    {
        $user = User::factory()->create();
        $map = fn (array $globe) => ['name' => 'X', 'width' => 512, 'height' => 512, 'document' => $this->document(['globe' => $globe])];

        $id = $this->actingAs($user)->postJson('/api/v1/maps', $map(['gores' => 24, 'offset' => -12.5, 'fit' => 'stretch']))
            ->assertCreated()->json('data.id');
        $this->getJson("/api/v1/maps/{$id}")->assertJsonPath('document.globe.gores', 24)
            ->assertJsonPath('document.globe.offset', -12.5);

        foreach ([
            ['gores' => 13, 'offset' => 0, 'fit' => 'contain'],
            ['gores' => 4, 'offset' => 0, 'fit' => 'contain'],
            ['gores' => 12, 'offset' => 200, 'fit' => 'contain'],
            ['gores' => 12, 'offset' => 0, 'fit' => 'zoom'],
            ['gores' => 12, 'offset' => 0],
            ['gores' => 12, 'offset' => 0, 'fit' => 'contain', 'extra' => 1],
        ] as $globe) {
            $this->postJson('/api/v1/maps', $map($globe))->assertUnprocessable();
        }
    }

    public function test_rename_and_thumbnail(): void
    {
        $user = User::factory()->create();
        $map = $this->createMap($user);

        $this->patchJson("/api/v1/maps/{$map['id']}", ['name' => 'Atlas of Al-Andalus'])
            ->assertOk()->assertJsonPath('data.name', 'Atlas of Al-Andalus')->assertJsonPath('data.revision', 1);

        $res = $this->post("/api/v1/maps/{$map['id']}/thumbnail", [
            'thumbnail' => UploadedFile::fake()->image('thumb.png', 320, 240),
        ])->assertOk();
        $this->assertNotNull($res->json('data.thumbnail_url'));
        Storage::disk('s3')->assertExists(Map::find($map['id'])->thumbnail_path);
    }

    public function test_name_settings_and_ranks_are_checked(): void
    {
        $this->actingAs(User::factory()->create());
        $names = ['byZoom' => true, 'avoid' => false, 'detail' => 1.5];
        $save = fn (array $names) => $this->postJson('/api/v1/maps', [
            'name' => 'Names', 'width' => 512, 'height' => 512,
            'document' => ['id' => 'x', 'name' => 'Names', 'layers' => [], 'names' => $names],
        ]);
        $id = $save($names)->assertCreated()->json('data.id');
        $this->getJson("/api/v1/maps/$id")->assertOk()->assertJsonPath('document.names', $names);
        $save(['detail' => 9] + $names)->assertJsonValidationErrors(['document.names.detail']);
        $save(['byZoom' => true])->assertJsonValidationErrors(['document.names.avoid']);

        $text = ['id' => 't', 'text' => 'X', 'x' => 0, 'y' => 0, 'rotation' => 0, 'boxWidth' => null];
        $this->assertSame('Invalid name rank.', TextRules::textError($text + ['rank' => 6]));
        $this->assertNotSame('Invalid name rank.', TextRules::textError($text + ['rank' => 5]));
    }

    public function test_layer_folders_are_kept_and_checked(): void
    {
        $this->actingAs(User::factory()->create());
        $folder = ['id' => 'f1', 'name' => 'اليابسة', 'visible' => true, 'locked' => false, 'opacity' => 0.5];
        $layer = fn (int $i) => ['id' => "l$i", 'name' => "L$i", 'folder' => 'f1', 'visible' => true, 'locked' => false, 'opacity' => 1, 'objects' => []];
        $save = fn (array $folders, int $layers = 100) => $this->postJson('/api/v1/maps', [
            'name' => 'Folders', 'width' => 512, 'height' => 512,
            'document' => ['id' => 'x', 'name' => 'Folders', 'layers' => array_map($layer, range(1, $layers)), 'folders' => $folders],
        ]);

        $id = $save([$folder, ['id' => 'f2', 'name' => '', 'parent' => 'f1', 'above' => null] + $folder])
            ->assertCreated()->json('data.id');
        $this->getJson("/api/v1/maps/$id")->assertOk()
            ->assertJsonPath('document.folders.0', $folder)
            ->assertJsonPath('document.folders.1.parent', 'f1')
            ->assertJsonPath('document.layers.99.folder', 'f1');

        $save([$folder], 101)->assertJsonValidationErrors(['document.layers']);
        $save([$folder, $folder])->assertJsonValidationErrors(['document.folders.0.id']);
        $save([['opacity' => 3] + $folder])->assertJsonValidationErrors(['document.folders.0.opacity']);
    }

    public function test_a_map_is_duplicated_with_its_document_and_preview(): void
    {
        $user = User::factory()->create();
        $map = $this->createMap($user, ['document' => $this->document(['label' => 'الأصل', 'coast' => (object) []])]);
        $this->post("/api/v1/maps/{$map['id']}/thumbnail", [
            'thumbnail' => UploadedFile::fake()->image('thumb.png', 320, 240),
        ])->assertOk();

        $copy = $this->postJson("/api/v1/maps/{$map['id']}/duplicate", ['name' => 'World (copy)', 'save_id' => 'copy-1'])
            ->assertCreated()
            ->assertJsonPath('data.name', 'World (copy)')
            ->assertJsonPath('data.revision', 1)
            ->assertJsonPath('data.width', 2048)
            ->json('data');
        $this->assertNotSame($map['id'], $copy['id']);
        $this->assertNotNull($copy['thumbnail_url']);
        $body = $this->getJson("/api/v1/maps/{$copy['id']}")->assertOk()->assertJsonPath('document.label', 'الأصل');
        $this->assertStringContainsString('"coast":{}', $body->getContent());

        // Sent again, its answer lost: the same copy, not another.
        $this->postJson("/api/v1/maps/{$map['id']}/duplicate", ['save_id' => 'copy-1'])
            ->assertCreated()->assertJsonPath('data.id', $copy['id']);
        $this->assertSame(2, $user->maps()->count());

        // Each has its own files: the copy outlives the original.
        $original = Map::find($map['id']);
        app(MapDocuments::class)->purge($original);
        $original->forceDelete();
        $this->getJson("/api/v1/maps/{$copy['id']}")->assertOk()->assertJsonPath('document.label', 'الأصل');
        Storage::disk('s3')->assertExists(Map::find($copy['id'])->thumbnail_path);
    }

    public function test_duplicating_follows_the_plan_and_ownership(): void
    {
        $user = User::factory()->create();
        $map = $this->createMap($user);
        $this->postJson("/api/v1/maps/{$map['id']}/duplicate")->assertCreated()->assertJsonPath('data.name', 'World');
        $this->postJson("/api/v1/maps/{$map['id']}/duplicate")->assertCreated();
        $this->postJson("/api/v1/maps/{$map['id']}/duplicate")
            ->assertForbidden()->assertJsonPath('code', 'plan_limit_reached')->assertJsonPath('max', 3);

        $this->actingAs(User::factory()->create())
            ->postJson("/api/v1/maps/{$map['id']}/duplicate")->assertForbidden();
    }

    public function test_exports_follow_the_plan_and_record_the_license(): void
    {
        $user = User::factory()->create();
        $map = $this->createMap($user);

        $this->postJson("/api/v1/maps/{$map['id']}/exports", ['width' => 4096, 'height' => 3072])
            ->assertForbidden()->assertJsonPath('limit', 'export_px')->assertJsonPath('max', 2048);
        $this->postJson("/api/v1/maps/{$map['id']}/exports", ['width' => 2048, 'height' => 1536])
            ->assertCreated()->assertJsonPath('data.commercial_use', false)->assertJsonPath('data.plan', 'explorer');

        $this->onPlan($user, 'atlas');
        $this->postJson("/api/v1/maps/{$map['id']}/exports", ['width' => 16384, 'height' => 12288])
            ->assertCreated()->assertJsonPath('data.commercial_use', true)->assertJsonPath('data.plan', 'atlas');

        $this->assertDatabaseCount('exports', 2);
    }

    public function test_exports_of_maps_kept_on_the_device_are_checked_too(): void
    {
        $user = User::factory()->create();
        $this->actingAs($user);

        $this->postJson('/api/v1/exports', ['width' => 4096, 'height' => 3072])
            ->assertForbidden()->assertJsonPath('limit', 'export_px')->assertJsonPath('max', 2048);
        $this->postJson('/api/v1/exports', ['width' => 2048, 'height' => 1536])
            ->assertCreated()->assertJsonPath('data.plan', 'explorer');
        $this->assertDatabaseHas('exports', ['user_id' => $user->id, 'map_id' => null, 'width' => 2048]);

        // Guests have no account to check against.
        $this->app['auth']->forgetGuards();
        $this->postJson('/api/v1/exports', ['width' => 512, 'height' => 512])->assertUnauthorized();
    }

    public function test_purging_the_trash_deletes_files(): void
    {
        $user = User::factory()->create();
        $map = $this->createMap($user);
        $this->deleteJson("/api/v1/maps/{$map['id']}")->assertNoContent();

        $this->artisan('maps:purge-trashed')->assertSuccessful();
        $this->assertSoftDeleted('maps', ['id' => $map['id']]); // too recent

        $this->travel(31)->days();
        $this->artisan('maps:purge-trashed')->assertSuccessful();
        $this->assertDatabaseMissing('maps', ['id' => $map['id']]);
        $this->assertSame([], Storage::disk('s3')->allFiles("maps/{$user->id}"));
    }

    public function test_line_tool_lines_are_validated_on_save(): void
    {
        $user = User::factory()->create();
        $line = LineStyleTest::look() + [
            'id' => 'line-1', 'kind' => 'line', 'closed' => false, 'name' => 'Northern Road', 'styleId' => 'p:dirtRoad',
            'nodes' => [['x' => 0.1, 'y' => 0.2], ['x' => 0.4, 'y' => 0.3, 't' => 'smooth', 'hi' => ['x' => -0.05, 'y' => 0], 'ho' => ['x' => 0.05, 'y' => 0]], ['x' => 0.7, 'y' => 0.2]],
        ];
        $doc = fn (array $l) => ['id' => 'x', 'name' => 'Lines', 'layers' => [['id' => 'l1', 'name' => 'Roads', 'visible' => true, 'locked' => false, 'opacity' => 1, 'objects' => [$l, ['id' => 's', 'kind' => 'stamp']]]]];

        $map = $this->createMap($user, ['document' => $doc($line)]);
        $this->getJson("/api/v1/maps/{$map['id']}")->assertOk()
            ->assertJsonPath('document.layers.0.objects.0.nodes.1.t', 'smooth')
            ->assertJsonPath('document.layers.0.objects.0.name', 'Northern Road');

        $broken = [
            'one node' => ['nodes' => [['x' => 0.1, 'y' => 0.1]]],
            'out of range' => ['nodes' => [['x' => 0.1, 'y' => 0.1], ['x' => 99, 'y' => 0.1]]],
            'closed with two nodes' => ['closed' => true, 'nodes' => [['x' => 0.1, 'y' => 0.1], ['x' => 0.2, 'y' => 0.1]]],
            'bad pattern' => ['stroke' => ['pattern' => 'zigzag'] + $line['stroke']],
            'too many nodes' => ['nodes' => array_fill(0, 2001, ['x' => 0.5, 'y' => 0.5])],
        ];
        foreach ($broken as $why => $patch) {
            $this->putJson("/api/v1/maps/{$map['id']}", ['revision' => 1, 'document' => $doc(array_replace($line, $patch))])
                ->assertUnprocessable()->assertJsonValidationErrors('document');
        }
        // Still at revision 1: nothing broken was stored.
        $this->getJson("/api/v1/maps/{$map['id']}")->assertJsonPath('data.revision', 1);
    }

    public function test_text_tool_texts_are_validated_on_save(): void
    {
        $user = User::factory()->create();
        $text = TextStyleTest::look() + [
            'id' => 'text-1', 'kind' => 'text', 'text' => "مملكة الأندلس\nKingdom of Andalusia", 'x' => 0.5, 'y' => 0.2, 'rotation' => -12,
            'boxWidth' => null, 'styleId' => 't:kingdomTitle', 'attach' => ['to' => 's', 'dx' => 0.01, 'dy' => -0.02],
            'path' => ['nodes' => [['x' => 0.2, 'y' => 0.3], ['x' => 0.5, 'y' => 0.25, 't' => 'smooth', 'hi' => ['x' => -0.1, 'y' => 0], 'ho' => ['x' => 0.1, 'y' => 0]], ['x' => 0.8, 'y' => 0.3]],
                'reverse' => false, 'align' => 'center', 'offset' => 0, 'side' => 'above', 'baseline' => 0.1, 'smooth' => true],
        ];
        $doc = fn (array $t) => ['id' => 'x', 'name' => 'Texts', 'layers' => [['id' => 'l1', 'name' => 'Names', 'visible' => true, 'locked' => false, 'opacity' => 1, 'objects' => [$t, ['id' => 's', 'kind' => 'stamp']]]]];

        $map = $this->createMap($user, ['document' => $doc($text)]);
        $this->getJson("/api/v1/maps/{$map['id']}")->assertOk()
            ->assertJsonPath('document.layers.0.objects.0.text', "مملكة الأندلس\nKingdom of Andalusia")
            ->assertJsonPath('document.layers.0.objects.0.path.nodes.1.t', 'smooth')
            ->assertJsonPath('document.layers.0.objects.0.features.dlig', true);

        $broken = [
            'empty' => ['text' => ''],
            'too long' => ['text' => str_repeat('م', 2001)],
            'off the map' => ['x' => 50],
            'bad width' => ['boxWidth' => -1],
            'bad font' => ['font' => '<b>'],
            'bad path' => ['path' => ['nodes' => [['x' => 0.1, 'y' => 0.1]]] + $text['path']],
            'bad link' => ['attach' => ['to' => 's', 'dx' => 'far', 'dy' => 0]],
            'bad outline' => ['outline' => ['position' => 'inside'] + $text['outline']],
        ];
        foreach ($broken as $why => $patch) {
            $this->putJson("/api/v1/maps/{$map['id']}", ['revision' => 1, 'document' => $doc(array_replace($text, $patch))])
                ->assertUnprocessable()->assertJsonValidationErrors('document');
        }
        $this->getJson("/api/v1/maps/{$map['id']}")->assertJsonPath('data.revision', 1);
    }

    public function test_shape_tool_shapes_are_validated_on_save(): void
    {
        $user = User::factory()->create();
        $shape = ShapeStyleTest::shape();
        $doc = fn (array $o) => ['id' => 'x', 'name' => 'Shapes', 'layers' => [['id' => 'l1', 'name' => 'Rooms', 'visible' => true, 'locked' => false, 'opacity' => 1, 'objects' => [$o]]]];

        $map = $this->createMap($user, ['document' => $doc($shape)]);
        $this->getJson("/api/v1/maps/{$map['id']}")->assertOk()
            ->assertJsonPath('document.layers.0.objects.0.parts.1.op', 'subtract')
            ->assertJsonPath('document.layers.0.objects.0.parts.1.parts.0.nodes.1.t', 'smooth')
            ->assertJsonPath('document.layers.0.objects.0.portals.0.part', 'a');

        $deep = $shape['parts'][0];
        for ($i = 0; $i < 6; $i++) {
            $deep = ['id' => "g{$i}", 'op' => 'add', 'parts' => [$deep]];
        }
        $many = array_map(fn ($i) => ['id' => "p{$i}"] + $shape['parts'][0], range(1, 70));
        $broken = [
            'no parts' => ['parts' => []],
            'bad op' => ['parts' => [['op' => 'merge'] + $shape['parts'][0]]],
            'two nodes' => ['parts' => [['nodes' => array_slice($shape['parts'][0]['nodes'], 0, 2)] + $shape['parts'][0]]],
            'node off the map' => ['parts' => [['nodes' => [['x' => 9, 'y' => 0], ['x' => 0, 'y' => 0], ['x' => 0, 'y' => 1]]] + $shape['parts'][0]]],
            'same ids' => ['parts' => [$shape['parts'][0], $shape['parts'][0]]],
            'too deep' => ['parts' => [$deep], 'portals' => []],
            'too many paths' => ['parts' => $many, 'portals' => []],
            'door on a group' => ['portals' => [['part' => 'g'] + $shape['portals'][0]]],
            'door elsewhere' => ['portals' => [['part' => 'nope'] + $shape['portals'][0]]],
            'bad prim' => ['parts' => [['prim' => ['kind' => 'blob'] + $shape['parts'][0]['prim']] + $shape['parts'][0], $shape['parts'][1]]],
            'bad frame' => ['frame' => ['x' => 0, 'y' => 0, 'rot' => 0, 'scale' => 0]],
            'bad fill' => ['fill' => ['type' => 'gradient'] + $shape['fill']],
        ];
        foreach ($broken as $why => $patch) {
            $this->putJson("/api/v1/maps/{$map['id']}", ['revision' => 1, 'document' => $doc(array_replace($shape, $patch))])
                ->assertUnprocessable()->assertJsonValidationErrors('document');
        }
        $this->getJson("/api/v1/maps/{$map['id']}")->assertJsonPath('data.revision', 1);
    }
}
