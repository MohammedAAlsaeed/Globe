<?php

namespace Tests\Feature;

use App\Models\Map;
use App\Models\User;
use Illuminate\Support\Carbon;
use Tests\TestCase;

class MapRevisionTest extends TestCase
{
    /** A map saved `$saves` times after its creation, a minute apart. */
    private function mapWithHistory(User $user, int $saves): string
    {
        Carbon::setTestNow('2026-12-01 10:00:00');
        $id = $this->actingAs($user)->postJson('/api/v1/maps', [
            'name' => 'World', 'width' => 2048, 'height' => 1536,
            'document' => $this->document(['v' => 1, 'label' => 'مرسم']),
        ])->assertCreated()->json('data.id');
        foreach (range(1, $saves) as $rev) {
            Carbon::setTestNow(Carbon::parse('2026-12-01 10:00:00')->addMinutes($rev));
            $this->putJson("/api/v1/maps/{$id}", ['revision' => $rev, 'document' => $this->document(['v' => $rev + 1])])
                ->assertOk();
        }
        Carbon::setTestNow();

        return $id;
    }

    public function test_the_history_lists_every_kept_revision_newest_first(): void
    {
        $user = User::factory()->create();
        $id = $this->mapWithHistory($user, 2);

        $list = $this->getJson("/api/v1/maps/{$id}/revisions")->assertOk()->json('data');
        $this->assertSame([3, 2, 1], array_column($list, 'revision'));
        $this->assertSame([true, false, false], array_column($list, 'current'));
        // Each revision says when it was saved.
        $this->assertSame([
            '2026-12-01T10:02:00+00:00',
            '2026-12-01T10:01:00+00:00',
            '2026-12-01T10:00:00+00:00',
        ], array_column($list, 'saved_at'));
        $this->assertGreaterThan(0, $list[0]['bytes']);
    }

    public function test_the_oldest_kept_revision_of_a_long_history_has_no_time(): void
    {
        config(['idrisi.maps.keep_versions' => 2]);
        $user = User::factory()->create();
        $id = $this->mapWithHistory($user, 4);

        $list = $this->getJson("/api/v1/maps/{$id}/revisions")->assertOk()->json('data');
        $this->assertSame([5, 4, 3], array_column($list, 'revision'));
        $this->assertSame('2026-12-01T10:03:00+00:00', $list[1]['saved_at']);
        $this->assertNull($list[2]['saved_at']);
    }

    public function test_a_revision_opens_exactly_as_saved(): void
    {
        $user = User::factory()->create();
        $id = $this->mapWithHistory($user, 2);

        $this->getJson("/api/v1/maps/{$id}/revisions/1")->assertOk()
            ->assertJsonPath('data.revision', 1)
            ->assertJsonPath('document.v', 1)
            ->assertJsonPath('document.label', 'مرسم');
        // The current revision opens too.
        $this->getJson("/api/v1/maps/{$id}/revisions/3")->assertOk()->assertJsonPath('document.v', 3);
        // One that was never kept, or isn't a number, doesn't.
        $this->getJson("/api/v1/maps/{$id}/revisions/9")->assertNotFound();
        $this->getJson("/api/v1/maps/{$id}/revisions/latest")->assertNotFound();
    }

    public function test_restoring_is_saving_the_old_document_as_a_new_revision(): void
    {
        $user = User::factory()->create();
        $id = $this->mapWithHistory($user, 2);
        $old = $this->getJson("/api/v1/maps/{$id}/revisions/1")->json('document');

        $this->putJson("/api/v1/maps/{$id}", ['revision' => 3, 'document' => $old])
            ->assertOk()->assertJsonPath('data.revision', 4);
        $this->getJson("/api/v1/maps/{$id}")->assertJsonPath('document.v', 1);
        // Nothing was lost: what was current before is in the history.
        $this->getJson("/api/v1/maps/{$id}/revisions/3")->assertOk()->assertJsonPath('document.v', 3);
    }

    public function test_the_history_is_private(): void
    {
        $owner = User::factory()->create();
        $id = $this->mapWithHistory($owner, 1);

        $this->actingAs(User::factory()->create());
        $this->getJson("/api/v1/maps/{$id}/revisions")->assertForbidden();
        $this->getJson("/api/v1/maps/{$id}/revisions/1")->assertForbidden();

        // A map in the trash has no history to open.
        Map::find($id)->delete();
        $this->actingAs($owner)->getJson("/api/v1/maps/{$id}/revisions")->assertNotFound();
    }
}
